import { describe, expect, it } from 'vitest';
import {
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

  it('caps total part pieces and array sizes on import to prevent DoS in 2D packer', () => {
    const hugeParts = Array.from({ length: 600 }, (_, i) => ({
      id: `p-${i}`,
      name: 'X'.repeat(500),
      materialId: 'm1',
      width: 500,
      height: 400,
      qty: 9999,
    }));
    const res = normalizeProject({
      id: 'dos',
      name: 'A'.repeat(1000),
      materials: [{ id: 'm1', name: 'Oak', width: 2800, height: 2070, pricePerSheet: 50 }],
      parts: hugeParts,
    })!;
    const totalPieces = res.parts.reduce((s, p) => s + p.qty, 0);
    expect(res.name.length).toBeLessThanOrEqual(SECURITY_LIMITS.maxStringLen);
    expect(res.parts.length).toBeLessThanOrEqual(SECURITY_LIMITS.maxPartRows);
    expect(totalPieces).toBeLessThanOrEqual(SECURITY_LIMITS.maxTotalPartPieces);
    expect(res.parts[0].name.length).toBeLessThanOrEqual(SECURITY_LIMITS.maxStringLen);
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
