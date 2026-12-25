export const SECURITY_LIMITS = {
  maxImportFileBytes: 2 * 1024 * 1024, // 2 MB
  maxMaterials: 100,
  maxPartRows: 500,
  maxHardwareRows: 500,
  maxQtyPerRow: 500,
  maxTotalPartPieces: 2500,
  maxStringLen: 200,
  maxNotesLen: 2000,
} as const;

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

/** Безопасный JSON.parse с защитой от Prototype Pollution. */
export function safeJsonParse(raw: string): unknown {
  return JSON.parse(raw, (key, value) => {
    if (DANGEROUS_KEYS.has(key)) return undefined;
    return value;
  });
}

/** Строгая валидация #RRGGBB цвета перед подстановкой в CSS. */
export function sanitizeHexColor(raw: unknown, fallback: string): string {
  return typeof raw === 'string' && HEX_COLOR_RE.test(raw.trim()) ? raw.trim() : fallback;
}

/** Санитизация имени скачиваемого файла (защита от path traversal и спецсимволов). */
export function sanitizeFilename(raw: string | undefined, fallback = 'order'): string {
  const cleaned = (raw ?? '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return cleaned || fallback;
}

export function clampText(raw: string, maxLen: number = SECURITY_LIMITS.maxStringLen): string {
  return raw.length > maxLen ? raw.slice(0, maxLen) : raw;
}
