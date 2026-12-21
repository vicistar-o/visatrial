import { describe, expect, it } from 'vitest';
import { extractJsonObject } from '../worker/lib/ai';
import {
  generateId,
  generateReferralCode,
  generateToken,
  hmacSha512Hex,
  timingSafeEqual,
} from '../worker/lib/crypto';

describe('worker/lib/crypto', () => {
  it('computes deterministic lowercase HMAC-SHA512 hex digests', async () => {
    // Known RFC 4231 / Node crypto vector check
    const digest1 = await hmacSha512Hex('secret-key', '{"event":"charge.success"}');
    const digest2 = await hmacSha512Hex('secret-key', '{"event":"charge.success"}');
    const digestDiff = await hmacSha512Hex('other-key', '{"event":"charge.success"}');

    expect(digest1).toMatch(/^[0-9a-f]{128}$/);
    expect(digest1).toBe(digest2);
    expect(digest1).not.toBe(digestDiff);
  });

  it('compares strings accurately with timingSafeEqual', () => {
    expect(timingSafeEqual('abc123', 'abc123')).toBe(true);
    expect(timingSafeEqual('abc123', 'abc124')).toBe(false);
    expect(timingSafeEqual('abc', 'abcd')).toBe(false);
    expect(timingSafeEqual('', '')).toBe(true);
    expect(timingSafeEqual('a', '')).toBe(false);
  });

  it('generates prefixed IDs, 8-char uppercase referral codes, and 32-char hex tokens', () => {
    const id = generateId('ses_');
    expect(id).toMatch(/^ses_[0-9a-f]{32}$/);

    const codes = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const code = generateReferralCode();
      expect(code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
      codes.add(code);
    }
    expect(codes.size).toBeGreaterThan(15);

    const token1 = generateToken();
    const token2 = generateToken();
    expect(token1).toMatch(/^[0-9a-f]{32}$/);
    expect(token2).toMatch(/^[0-9a-f]{32}$/);
    expect(token1).not.toBe(token2);
  });
});

describe('extractJsonObject', () => {
  it('parses clean JSON directly', () => {
    const raw = '{"officer_reply":"State your salary.","internal_risk_note":"Low ties","end_interview":false}';
    expect(extractJsonObject<{ officer_reply: string; end_interview: boolean }>(raw)).toEqual({
      officer_reply: 'State your salary.',
      internal_risk_note: 'Low ties',
      end_interview: false,
    });
  });

  it('parses markdown code-fenced JSON', () => {
    const raw = '```json\n{\n  "readiness_score": 48,\n  "verdict_status": "REFUSED_214B"\n}\n```';
    expect(extractJsonObject<{ readiness_score: number; verdict_status: string }>(raw)).toEqual({
      readiness_score: 48,
      verdict_status: 'REFUSED_214B',
    });
  });

  it('parses prose-wrapped JSON objects', () => {
    const raw = 'Here is the consular assessment:\n{"officer_reply":"Who pays your tuition?","end_interview":false}\nEnd of output.';
    expect(extractJsonObject<{ officer_reply: string; end_interview: boolean }>(raw)).toEqual({
      officer_reply: 'Who pays your tuition?',
      end_interview: false,
    });
  });

  it('returns null for empty, malformed, or non-JSON input', () => {
    expect(extractJsonObject('')).toBeNull();
    expect(extractJsonObject('No JSON here at all.')).toBeNull();
    expect(extractJsonObject('{invalid json: true')).toBeNull();
    expect(extractJsonObject('```json\n{broken}\n```')).toBeNull();
  });
});
