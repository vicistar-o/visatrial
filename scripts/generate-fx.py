#!/usr/bin/env python3
"""Synthesize ambient embassy waiting-room and mechanical keyboard FX MP3s."""

from __future__ import annotations

import math
import os
import random
import shutil
import struct
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
OUTPUT_DIR = ROOT_DIR / "public" / "audio"
SAMPLE_RATE = 44100
MIN_VALID_BYTES = 3072  # 3KB
FORCE = "--force" in sys.argv


def clamp(x: float, lo: float = -1.0, hi: float = 1.0) -> float:
    return lo if x < lo else (hi if x > hi else x)


def write_wav_mono(path: Path, samples: list[float], sample_rate: int = SAMPLE_RATE) -> None:
    frames = bytearray(len(samples) * 2)
    for i, s in enumerate(samples):
        val = int(clamp(s) * 32767.0)
        struct.pack_into("<h", frames, i * 2, val)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(frames)


def write_wav_stereo(
    path: Path, left: list[float], right: list[float], sample_rate: int = SAMPLE_RATE
) -> None:
    n = min(len(left), len(right))
    frames = bytearray(n * 4)
    for i in range(n):
        lv = int(clamp(left[i]) * 32767.0)
        rv = int(clamp(right[i]) * 32767.0)
        struct.pack_into("<hh", frames, i * 4, lv, rv)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(frames)


def one_pole_lp(samples: list[float], cutoff_hz: float, sr: int = SAMPLE_RATE) -> list[float]:
    rc = 1.0 / (2.0 * math.pi * cutoff_hz)
    dt = 1.0 / sr
    alpha = dt / (rc + dt)
    out = [0.0] * len(samples)
    y = 0.0
    for i, x in enumerate(samples):
        y += alpha * (x - y)
        out[i] = y
    return out


def one_pole_hp(samples: list[float], cutoff_hz: float, sr: int = SAMPLE_RATE) -> list[float]:
    rc = 1.0 / (2.0 * math.pi * cutoff_hz)
    dt = 1.0 / sr
    alpha = rc / (rc + dt)
    out = [0.0] * len(samples)
    y = 0.0
    prev_x = 0.0
    for i, x in enumerate(samples):
        y = alpha * (y + x - prev_x)
        prev_x = x
        out[i] = y
    return out


def make_pink_noise(n: int, rng: random.Random) -> list[float]:
    # Paul Kellet refined pink noise approximation
    b0 = b1 = b2 = b3 = b4 = b5 = b6 = 0.0
    out = [0.0] * n
    for i in range(n):
        white = rng.uniform(-1.0, 1.0)
        b0 = 0.99886 * b0 + white * 0.0555179
        b1 = 0.99332 * b1 + white * 0.0750759
        b2 = 0.96900 * b2 + white * 0.1538520
        b3 = 0.86650 * b3 + white * 0.3104856
        b4 = 0.55000 * b4 + white * 0.5329522
        b5 = -0.7616 * b5 - white * 0.0168980
        out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11
        b6 = white * 0.115926
    return out


def make_seamless_loop(samples: list[float], target_len: int, fade_len: int) -> list[float]:
    """Crossfade tail into head with equal-power curve so looping is click-free."""
    out = samples[:target_len]
    for i in range(fade_len):
        t = i / float(fade_len)
        fade_in = math.sin(t * math.pi * 0.5)
        fade_out = math.cos(t * math.pi * 0.5)
        out[i] = out[i] * fade_in + samples[target_len + i] * fade_out
    return out


def normalize_peak(samples: list[float], target_peak: float) -> list[float]:
    peak = max((abs(s) for s in samples), default=0.0)
    if peak < 1e-9:
        return samples
    gain = target_peak / peak
    return [s * gain for s in samples]


def synth_embassy_channel(duration_s: float, seed: int) -> list[float]:
    rng = random.Random(seed)
    fade_s = 2.0
    target_n = int(duration_s * SAMPLE_RATE)
    fade_n = int(fade_s * SAMPLE_RATE)
    total_n = target_n + fade_n

    # 1. Soft HVAC air-handling rumble (low-passed pink noise)
    hvac_raw = make_pink_noise(total_n, rng)
    hvac_lp = one_pole_lp(one_pole_lp(hvac_raw, 210.0), 320.0)

    # 2. Distant waiting-room murmur (band-limited pink noise modulated by slow syllable-like waves)
    murmur_src = make_pink_noise(total_n, rng)
    murmur_bp = one_pole_hp(murmur_src, 180.0)
    murmur_bp = one_pole_lp(one_pole_lp(murmur_bp, 680.0), 820.0)

    # Second slightly higher distant crowd band
    murmur2_src = make_pink_noise(total_n, rng)
    murmur2_bp = one_pole_hp(murmur2_src, 320.0)
    murmur2_bp = one_pole_lp(one_pole_lp(murmur2_bp, 920.0), 1050.0)

    # Slow random phases for organic, non-periodic crowd ebb and flow
    p1 = rng.uniform(0.0, math.tau)
    p2 = rng.uniform(0.0, math.tau)
    p3 = rng.uniform(0.0, math.tau)
    p4 = rng.uniform(0.0, math.tau)
    p5 = rng.uniform(0.0, math.tau)

    # Faint air-conditioning hum frequencies that wrap cleanly over 12s
    hum_phase_a = rng.uniform(0.0, math.tau)
    hum_phase_b = rng.uniform(0.0, math.tau)

    combined = [0.0] * total_n
    for i in range(total_n):
        t = i / SAMPLE_RATE
        # Slow crowd modulation (unintelligible distant murmur)
        env1 = 0.55 + 0.25 * math.sin(math.tau * 0.19 * t + p1) + 0.15 * math.sin(
            math.tau * 2.1 * t + p2
        )
        env2 = 0.35 + 0.28 * math.sin(math.tau * 0.31 * t + p3) + 0.20 * math.sin(
            math.tau * 3.4 * t + p4
        ) * (0.5 + 0.5 * math.sin(math.tau * 0.47 * t + p5))

        hum = (
            0.012 * math.sin(math.tau * 60.0 * t + hum_phase_a)
            + 0.006 * math.sin(math.tau * 120.0 * t + hum_phase_b)
        )

        combined[i] = (
            hvac_lp[i] * 0.85
            + murmur_bp[i] * 0.48 * env1
            + murmur2_bp[i] * 0.22 * max(0.0, env2)
            + hum
        )

    # Subtle muted paper/room stir events (soft, low-passed bursts)
    for _ in range(5):
        start = rng.randint(int(0.5 * SAMPLE_RATE), total_n - int(0.8 * SAMPLE_RATE))
        length = rng.randint(int(0.18 * SAMPLE_RATE), int(0.45 * SAMPLE_RATE))
        burst = one_pole_lp(
            one_pole_hp([rng.uniform(-1.0, 1.0) for _ in range(length)], 400.0),
            1200.0,
        )
        amp = rng.uniform(0.012, 0.025)
        for j in range(length):
            w = math.sin(math.pi * j / length) ** 2
            combined[start + j] += burst[j] * w * amp

    # Final gentle low-pass so the room bed stays warm and sits under officer TTS
    combined = one_pole_lp(combined, 1100.0)
    return make_seamless_loop(combined, target_n, fade_n)


def generate_embassy_room(wav_path: Path) -> None:
    duration_s = 12.0
    left = synth_embassy_channel(duration_s, seed=21401)
    right = synth_embassy_channel(duration_s, seed=21402)

    # Gentle joint normalization to keep embassy ambience subtle (~ -16 dBFS peak)
    peak = max(
        max((abs(s) for s in left), default=0.0),
        max((abs(s) for s in right), default=0.0),
    )
    target_peak = 0.16
    gain = target_peak / peak if peak > 1e-9 else 1.0
    left = [s * gain for s in left]
    right = [s * gain for s in right]
    write_wav_stereo(wav_path, left, right)


def add_keystroke(
    buf: list[float],
    start_s: float,
    rng: random.Random,
    is_space: bool = False,
    is_enter: bool = False,
    velocity: float = 1.0,
) -> None:
    start_idx = int(start_s * SAMPLE_RATE)
    if start_idx >= len(buf):
        return

    # Key press downstroke (crisp transient + body thud + subtle keycap rattle)
    press_dur = int((0.055 if is_space or is_enter else 0.042) * SAMPLE_RATE)
    click_dur = int(0.005 * SAMPLE_RATE)

    if is_space:
        body_freq = rng.uniform(165.0, 210.0)
        tick_freq = rng.uniform(1450.0, 1950.0)
    elif is_enter:
        body_freq = rng.uniform(210.0, 270.0)
        tick_freq = rng.uniform(1800.0, 2500.0)
    else:
        body_freq = rng.uniform(320.0, 560.0)
        tick_freq = rng.uniform(2400.0, 4400.0)

    body_decay = rng.uniform(120.0, 190.0) if not is_space else rng.uniform(85.0, 120.0)
    tick_decay = rng.uniform(290.0, 460.0)
    click_decay = rng.uniform(750.0, 1150.0)

    raw_click = [rng.uniform(-1.0, 1.0) for _ in range(click_dur)]
    click_noise = one_pole_hp(raw_click, 1200.0)

    phase_b = 0.0
    phase_t = 0.0
    for i in range(press_dur):
        idx = start_idx + i
        if idx >= len(buf):
            break
        t = i / SAMPLE_RATE
        # Slight pitch drop gives convincing hollow keycap feel
        fb = body_freq * (1.0 - 0.25 * min(1.0, t * 40.0))
        phase_b += math.tau * fb / SAMPLE_RATE
        phase_t += math.tau * tick_freq / SAMPLE_RATE

        body = math.sin(phase_b) * math.exp(-body_decay * t) * 0.58
        tick = math.sin(phase_t) * math.exp(-tick_decay * t) * 0.26
        noise = (
            click_noise[i] * math.exp(-click_decay * t) * 0.72
            if i < click_dur
            else 0.0
        )
        # Subtle mid scratch from switch housing
        housing = rng.uniform(-1.0, 1.0) * math.exp(-380.0 * t) * 0.14
        buf[idx] += (body + tick + noise + housing) * velocity

    # Key release upstroke (lighter, slightly higher snap)
    up_delay_s = rng.uniform(0.038, 0.072)
    up_idx = int((start_s + up_delay_s) * SAMPLE_RATE)
    up_dur = int(0.025 * SAMPLE_RATE)
    up_freq = rng.uniform(950.0, 1650.0)
    up_vel = velocity * rng.uniform(0.28, 0.42)
    phase_u = 0.0
    for i in range(up_dur):
        idx = up_idx + i
        if idx >= len(buf):
            break
        t = i / SAMPLE_RATE
        phase_u += math.tau * up_freq / SAMPLE_RATE
        sig = (
            math.sin(phase_u) * math.exp(-260.0 * t) * 0.45
            + rng.uniform(-1.0, 1.0) * math.exp(-620.0 * t) * 0.45
        )
        buf[idx] += sig * up_vel


def generate_keyboard(wav_path: Path) -> None:
    rng = random.Random(21499)
    duration_s = 2.2
    n = int(duration_s * SAMPLE_RATE)
    buf = [0.0] * n

    # Two crisp rhythmic typing bursts + space + final enter tap (fits cleanly in 2.2s)
    events: list[tuple[float, bool, bool, float]] = [
        # Burst 1: quick consular note typing
        (0.08, False, False, 0.92),
        (0.16, False, False, 0.78),
        (0.25, False, False, 0.88),
        (0.32, False, False, 0.74),
        (0.41, False, False, 0.95),
        (0.50, True, False, 0.84),   # space
        # Short hesitation
        (0.68, False, False, 0.86),
        (0.75, False, False, 0.91),
        (0.84, False, False, 0.76),
        (0.92, False, False, 0.89),
        (1.00, False, False, 0.80),
        (1.10, True, False, 0.87),   # space
        # Burst 2: crisp follow-up tap
        (1.26, False, False, 0.94),
        (1.34, False, False, 0.82),
        (1.42, False, False, 0.90),
        (1.51, False, False, 0.79),
        (1.60, False, False, 0.86),
        (1.74, False, False, 0.88),
        (1.94, False, True, 1.00),   # Enter key
    ]

    for t_s, is_space, is_enter, vel in events:
        jitter = rng.uniform(-0.008, 0.008)
        add_keystroke(
            buf,
            max(0.01, t_s + jitter),
            rng,
            is_space=is_space,
            is_enter=is_enter,
            velocity=vel,
        )

    # Gentle high-pass to remove any DC drift, then normalize crisp peak (-6 dBFS)
    buf = one_pole_hp(buf, 80.0)
    buf = normalize_peak(buf, 0.50)

    # Short tail fade-out (last 40ms) for clean ending
    fade_out_n = int(0.04 * SAMPLE_RATE)
    for i in range(fade_out_n):
        idx = n - fade_out_n + i
        if 0 <= idx < n:
            buf[idx] *= 1.0 - (i / fade_out_n)

    write_wav_mono(wav_path, buf)


def encode_mp3(ffmpeg_bin: str, wav_path: Path, mp3_path: Path, bitrate: str) -> None:
    tmp_mp3 = mp3_path.with_name(f".{mp3_path.stem}.tmp.mp3")
    cmd = [
        ffmpeg_bin,
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        str(wav_path),
        "-codec:a",
        "libmp3lame",
        "-b:a",
        bitrate,
        "-f",
        "mp3",
        str(tmp_mp3),
    ]
    subprocess.run(cmd, check=True)
    size = tmp_mp3.stat().st_size
    if size <= MIN_VALID_BYTES:
        tmp_mp3.unlink(missing_ok=True)
        raise RuntimeError(
            f"Encoded file {mp3_path.name} is too small ({size} bytes)."
        )
    os.replace(tmp_mp3, mp3_path)


def main() -> None:
    ffmpeg_bin = shutil.which("ffmpeg")
    if not ffmpeg_bin:
        print(
            "ERROR: ffmpeg is not installed or not on PATH. Install ffmpeg and retry.",
            file=sys.stderr,
        )
        sys.exit(1)

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    targets = [
        ("fx_embassy_room.mp3", generate_embassy_room, "64k"),
        ("fx_keyboard.mp3", generate_keyboard, "96k"),
    ]

    with tempfile.TemporaryDirectory(prefix="visatrial_fx_") as tmp_dir:
        tmp_path = Path(tmp_dir)
        for filename, generator, bitrate in targets:
            out_path = OUTPUT_DIR / filename
            if not FORCE and out_path.exists() and out_path.stat().st_size > MIN_VALID_BYTES:
                print(f"SKIP {filename} ({out_path.stat().st_size} bytes already exist)")
                continue

            wav_path = tmp_path / filename.replace(".mp3", ".wav")
            generator(wav_path)
            encode_mp3(ffmpeg_bin, wav_path, out_path, bitrate)
            print(f"OK   {filename} ({out_path.stat().st_size} bytes, bitrate={bitrate})")

    print("\nFX generation complete.")


if __name__ == "__main__":
    main()
