import { ProjectData } from '../types';

export const SECURITY_LIMITS = {
  maxImportFileBytes: 2 * 1024 * 1024, // 2 MB
  maxMaterials: 500,
  maxPartRows: 5000,
  maxHardwareRows: 5000,
  maxTotalPartPieces: 10000,
} as const;

/** Слишком большой заказ отклоняем целиком: урезанный выглядел бы как настоящий. */
export function exceedsImportLimits(
  project: Pick<ProjectData, 'materials' | 'parts' | 'hardware'>
): boolean {
  return (
    project.materials.length > SECURITY_LIMITS.maxMaterials ||
    project.parts.length > SECURITY_LIMITS.maxPartRows ||
    project.hardware.length > SECURITY_LIMITS.maxHardwareRows ||
    project.parts.reduce((sum, p) => sum + p.qty, 0) > SECURITY_LIMITS.maxTotalPartPieces
  );
}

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
