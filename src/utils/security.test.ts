import { describe, expect, it } from 'vitest';
import {
  exceedsImportLimits,
  safeJsonParse,
  sanitizeFilename,
  sanitizeHexColor,
  SECURITY_LIMITS,
} from './security';
import { normalizeProject } from './normalizeProject';
import { sanitizeCsvCell } from './csv';

describe('Security hardening', () => {
  it('strips __proto__, constructor, and prototype keys to prevent prototype pollution', () => {
    const malicious = '{"__proto__":{"polluted":true},"constructor":{"prototype":{"x":1}},"ok":42}';
    const parsed = safeJsonParse(malicious) as Record<string, unknown>;
    expect(parsed.ok).toBe(42);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(parsed, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(parsed, 'constructor')).toBe(false);
  });

  it('keeps large saved orders intact and flags oversized imports instead of trimming them', () => {
    const make = (rows: number, qty: number) =>
      normalizeProject({
        name: 'A'.repeat(1000),
        materials: [{ id: 'm1', name: 'Oak', width: 2800, height: 2070, pricePerSheet: 50 }],
        parts: Array.from({ length: rows }, (_, i) => ({
          id: `p-${i}`,
          materialId: 'm1',
          width: 500,
          height: 400,
          qty,
        })),
      })!;
    const big = make(600, 10);
    expect(big.name).toHaveLength(1000);
    expect(big.parts).toHaveLength(600);
    expect(make(1, 1000).parts[0].qty).toBe(1000);
    expect(exceedsImportLimits(big)).toBe(false);
    expect(exceedsImportLimits(make(600, 9999))).toBe(true);
    expect(exceedsImportLimits(make(SECURITY_LIMITS.maxPartRows + 1, 1))).toBe(true);
  });

  it('sanitizes download filenames against path traversal and special characters', () => {
    expect(sanitizeFilename('../../etc/passwd')).toBe('etc_passwd');
    expect(sanitizeFilename('NC-2026-0418')).toBe('NC-2026-0418');
    expect(sanitizeFilename('///...///', 'fallback')).toBe('fallback');
  });

  it('rejects CSS injection strings in hex color fields', () => {
    expect(sanitizeHexColor('#d97706', '#000000')).toBe('#d97706');
    expect(sanitizeHexColor('red; background: url(https://evil.test)', '#d97706')).toBe('#d97706');
    expect(sanitizeHexColor('javascript:alert(1)', '#d97706')).toBe('#d97706');
  });

  it('neutralizes CSV formula injection even with leading tabs or newlines', () => {
    expect(sanitizeCsvCell('=HYPERLINK("http://evil")')).toBe(`'=HYPERLINK("http://evil")`);
    expect(sanitizeCsvCell('\t=CMD()')).toBe(`'\t=CMD()`);
    expect(sanitizeCsvCell('\r\n+1+1')).toBe(`'\r\n+1+1`);
  });
});
