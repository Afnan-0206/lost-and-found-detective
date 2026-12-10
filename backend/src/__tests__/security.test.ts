import { describe, expect, it } from 'vitest';
import {
  constantTimeHashEqual,
  generateCaseToken,
  hashCaseToken
} from '../security/caseTokenService.js';
import { normalizeAnswer, hashNormalizedAnswer, scoreAnswerMatch } from '../services/verificationService.js';
import { stripImageMetadata } from '../storage/storageService.js';

describe('Security & Verification Unit Tests', () => {
  it('generates 256-bit base64url tokens and hashes deterministically', () => {
    const t1 = generateCaseToken();
    const t2 = generateCaseToken();
    expect(t1).not.toBe(t2);
    expect(t1.length).toBeGreaterThanOrEqual(42); // 32 bytes base64url >= 43 chars
    const h1 = hashCaseToken(t1);
    const h2 = hashCaseToken(t1);
    expect(h1).toHaveLength(64);
    expect(constantTimeHashEqual(h1, h2)).toBe(true);
    expect(constantTimeHashEqual(h1, hashCaseToken(t2))).toBe(false);
  });

  it('normalizes and scores verification answers deterministically', () => {
    const expected = normalizeAnswer('  A.M.  ');
    const hash = hashNormalizedAnswer(expected);
    expect(scoreAnswerMatch('a m', expected, hash)).toBe(1.0);
    expect(scoreAnswerMatch('Z.Z.', expected, hash)).toBe(0);
  });

  it('strips JPEG APP1 EXIF segment from image buffer', () => {
    // Minimal JPEG: SOI (FF D8) + APP1 EXIF (FF E1 00 08 'E' 'x' 'i' 'f' 00 00) + EOI (FF D9)
    const fakeJpegWithExif = Buffer.from([
      0xff, 0xd8,
      0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00,
      0xff, 0xd9
    ]);
    const res = stripImageMetadata(fakeJpegWithExif, 'image/jpeg');
    expect(res.stripped).toBe(true);
    expect(res.buffer.equals(Buffer.from([0xff, 0xd8, 0xff, 0xd9]))).toBe(true);
  });
});
