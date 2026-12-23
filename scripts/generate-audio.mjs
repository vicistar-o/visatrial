#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");
const OUTPUT_DIR = path.join(ROOT_DIR, "public", "audio");
const DEV_VARS_PATH = path.join(ROOT_DIR, ".dev.vars");

const MIN_VALID_BYTES = 3072; // 3KB
const PRIMARY_MODEL = "flux-cliff-en";
const FALLBACK_MODEL = "aura-2-orion-en";

const FORCE = process.argv.includes("--force");

/**
 * Formats text specifically for natural Deepgram Flux TTS pronunciation
 * while keeping on-screen captions normal.
 * Never combines `pronounce` overrides with `speed` or `pause`.
 */
function formatForTts(text) {
  return text
    .replace(/214\s*\(?b\)?/gi, "two fourteen B")
    .replace(/\bI-20\b/gi, "I twenty")
    .replace(/\s*—\s*/g, ", ")
    .replace(/\s+/g, " ")
    .trim();
}

const CLIPS = [
  // Calm, cold questions: speed=0.95 (heavy authority)
  {
    file: "q1_f1.mp3",
    speed: 0.95,
    text: "Next. Passport and I-20. Why are you going to the US, and why this specific school?",
  },
  {
    file: "q1_b1b2.mp3",
    speed: 0.95,
    text: "Next. Passport. What's the exact purpose of your trip, and how long are you staying?",
  },
  {
    file: "q1_j1.mp3",
    speed: 0.95,
    text: "Next. Passport. What exact program are you going for, and who is sponsoring it?",
  },
  {
    file: "q2_refusal.mp3",
    speed: 0.95,
    text: "Hold on. I see a prior refusal on your file. What has actually changed in your situation since last time?",
  },
  {
    file: "q2_relative.mp3",
    speed: 0.95,
    text: "Why is a relative or friend paying thousands of dollars for this instead of you paying yourself?",
  },
  {
    file: "q2_parents.mp3",
    speed: 0.95,
    text: "Your parents are paying for this. What exactly do they do, and how much do they make a year?",
  },
  {
    file: "q2_self.mp3",
    speed: 0.95,
    text: "You're paying yourself. What do you do, how much do you earn a month, and why spend that much on this?",
  },
  {
    file: "q2_org.mp3",
    speed: 0.95,
    text: "An organization is funding you. Why did they pick you, and what happens the exact day this program ends?",
  },
  {
    file: "q3_f1_return.mp3",
    speed: 0.95,
    text: "Be straight with me. Why pay all this money for a degree you can get at home? What stops you from just staying after graduation?",
  },
  {
    file: "q3_young_notravel.mp3",
    speed: 0.95,
    text: "You're young, unmarried, and you've never left your country before. Why should I believe you're actually coming back?",
  },
  {
    file: "q3_thin_work.mp3",
    speed: 0.95,
    text: "Your job ties back home look thin. Give me one solid reason that forces you to return on time.",
  },
  {
    file: "q3_strong.mp3",
    speed: 0.95,
    text: "Plenty of people with good jobs, families, and travel history still overstay. Give me one concrete reason, not a speech, why you can't stay past your return date.",
  },
  // Impatient cut-offs: speed=1.05 (sharper, faster interruption pacing)
  {
    file: "cut_silent.mp3",
    speed: 1.05,
    text: "I didn't hear an answer. Freezing up at the window is an instant refusal. Speak clearly and try again.",
  },
  {
    file: "cut_ramble.mp3",
    speed: 1.05,
    text: "Stop. {pause:{duration_ms:500}} That's way too long. Real interviews last two minutes, not ten. Your file is already flagged under 214(b). Before I decide your file, I have three follow-up questions.",
  },
  {
    file: "cut_hesitate.mp3",
    speed: 1.05,
    text: "Hold on. You hesitated when I pressed you, and that raised a 214(b) red flag. Before I decide your file, I have three follow-up questions.",
  },
  {
    file: "cut_quiet.mp3",
    speed: 1.05,
    text: "Hold on. You sound unsure and quiet. Officers read low energy as nervousness. Before I decide your file, I have three follow-up questions.",
  },
  {
    file: "cut_trigger.mp3",
    speed: 1.05,
    text: "Hold on. Stop right there. What you just said raised a 214(b) red flag. Before I decide your file, I have three follow-up questions.",
  },
  {
    file: "cut_rehearsed.mp3",
    speed: 1.05,
    text: "Stop right there. That sounds memorized, like a rehearsed script. Officers refuse rehearsed answers every day. Before I decide your file, I have three unscripted follow-up questions.",
  },
];

function loadDeepgramApiKey() {
  const fromEnv = process.env.DEEPGRAM_API_KEY?.trim();
  if (fromEnv) return fromEnv;

  if (fs.existsSync(DEV_VARS_PATH)) {
    const raw = fs.readFileSync(DEV_VARS_PATH, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const cleaned = trimmed.startsWith("export ")
        ? trimmed.slice("export ".length).trim()
        : trimmed;
      const eqIdx = cleaned.indexOf("=");
      if (eqIdx === -1) continue;
      const key = cleaned.slice(0, eqIdx).trim();
      if (key !== "DEEPGRAM_API_KEY") continue;
      let val = cleaned.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1).trim();
      }
      if (val) return val;
    }
  }

  return "";
}

function isQuotaError(status, bodyText) {
  if (status === 402 || status === 429) return true;
  return /quota|insufficient|credit|balance|payment required|rate limit/i.test(bodyText);
}

function isModelError(status, bodyText) {
  if (status !== 400 && status !== 404) return false;
  return /model|voice|not found|unknown|invalid/i.test(bodyText) || status === 404;
}

async function synthesizeFlux(apiKey, model, speed, text) {
  const url = `https://api.deepgram.com/v2/speak?model=${encodeURIComponent(
    model
  )}&speed=${speed.toFixed(2)}&encoding=mp3`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Token ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ text }),
  });

  if (!res.ok) {
    const bodyText = await res.text().catch(() => "");
    return { ok: false, status: res.status, bodyText };
  }

  const arrayBuffer = await res.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  return {
    ok: true,
    buffer,
    model,
    breaksApplied: res.headers.get("dg-breaks-applied") || "0",
  };
}

async function synthesizeV1Fallback(apiKey, model, text) {
  const cleanText = text.replace(/\{pause:[^}]*\}\s*/g, "").replace(/\{pause:\{[^}]*\}\}\s*/g, "");
  const url = `https://api.deepgram.com/v1/speak?model=${encodeURIComponent(
    model
  )}&encoding=mp3`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Token ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ text: cleanText }),
  });

  if (!res.ok) {
    const bodyText = await res.text().catch(() => "");
    return { ok: false, status: res.status, bodyText };
  }

  const arrayBuffer = await res.arrayBuffer();
  return { ok: true, buffer: Buffer.from(arrayBuffer), model, breaksApplied: "0" };
}

async function main() {
  const apiKey = loadDeepgramApiKey();
  if (!apiKey) {
    console.error(
      "ERROR: DEEPGRAM_API_KEY is not set in process.env or .dev.vars. Aborting."
    );
    process.exit(1);
  }

  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  let usingFallback = false;
  let generated = 0;
  let skipped = 0;

  for (const clip of CLIPS) {
    const outPath = path.join(OUTPUT_DIR, clip.file);
    if (!FORCE && fs.existsSync(outPath)) {
      const size = fs.statSync(outPath).size;
      if (size > MIN_VALID_BYTES) {
        console.log(`SKIP ${clip.file} (${size} bytes already exist)`);
        skipped++;
        continue;
      }
    }

    const spokenText = formatForTts(clip.text);
    const speed = clip.speed ?? 0.95;

    let result = usingFallback
      ? await synthesizeV1Fallback(apiKey, FALLBACK_MODEL, spokenText)
      : await synthesizeFlux(apiKey, PRIMARY_MODEL, speed, spokenText);

    if (!result.ok && (result.status === 401 || result.status === 403)) {
      console.error(
        `FATAL: Deepgram authentication/authorization error (${result.status}) for ${clip.file}: ${result.bodyText}`
      );
      process.exit(1);
    }

    if (!result.ok && isQuotaError(result.status, result.bodyText)) {
      console.error(
        `FATAL: Deepgram quota/billing error (${result.status}) for ${clip.file}: ${result.bodyText}`
      );
      process.exit(1);
    }

    if (!result.ok && !usingFallback && isModelError(result.status, result.bodyText)) {
      console.warn(
        `Flux TTS "${PRIMARY_MODEL}" returned ${result.status}; falling back to v1 "${FALLBACK_MODEL}".`
      );
      usingFallback = true;
      result = await synthesizeV1Fallback(apiKey, FALLBACK_MODEL, spokenText);
    }

    if (!result.ok) {
      console.error(
        `FATAL: Deepgram TTS failed (${result.status}) for ${clip.file}: ${result.bodyText}`
      );
      process.exit(1);
    }

    if (result.buffer.length <= MIN_VALID_BYTES) {
      console.error(
        `FATAL: Received unexpectedly small audio buffer (${result.buffer.length} bytes) for ${clip.file}. Refusing to write placeholder.`
      );
      process.exit(1);
    }

    const tmpPath = `${outPath}.tmp`;
    fs.writeFileSync(tmpPath, result.buffer);
    fs.renameSync(tmpPath, outPath);
    generated++;
    console.log(
      `OK   ${clip.file} (${result.buffer.length} bytes, model=${result.model}, speed=${speed}, breaks=${result.breaksApplied})`
    );
  }

  console.log(
    `\nDone. Generated: ${generated}, Skipped: ${skipped}, Model: ${
      usingFallback ? FALLBACK_MODEL : PRIMARY_MODEL
    }`
  );
}

main().catch((err) => {
  console.error("FATAL:", err?.message || err);
  process.exit(1);
});
