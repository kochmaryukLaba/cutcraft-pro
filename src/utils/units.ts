import { LanguageCode } from '../types';
import { formatNum } from './format';

export type UnitSystem = 'mm' | 'in';

export const MM_PER_INCH = 25.4;
export const SQFT_PER_SQM = 10.7639104;
export const FT_PER_M = 3.2808399;

export function mmToUnit(mm: number, unit: UnitSystem): number {
  if (unit === 'mm') return Math.round(mm * 10) / 10;
  return Math.round((mm / MM_PER_INCH) * 100) / 100;
}

export function unitToMm(val: number, unit: UnitSystem): number {
  if (unit === 'mm') return Math.round(val * 10) / 10;
  return Math.round(val * MM_PER_INCH * 10) / 10;
}

export function unitSuffix(unit: UnitSystem): string {
  return unit === 'in' ? 'in' : 'mm';
}

export function formatDim(mm: number, unit: UnitSystem, lang: LanguageCode = 'en'): string {
  if (unit === 'in') {
    return `${formatNum(mm / MM_PER_INCH, 2, lang)}"`;
  }
  return `${formatNum(mm, 1, lang)} mm`;
}

export function formatDimPair(
  wMm: number,
  hMm: number,
  unit: UnitSystem,
  lang: LanguageCode = 'en'
): string {
  if (unit === 'in') {
    return `${formatNum(wMm / MM_PER_INCH, 2, lang)}" × ${formatNum(hMm / MM_PER_INCH, 2, lang)}"`;
  }
  return `${formatNum(wMm, 1, lang)} × ${formatNum(hMm, 1, lang)} mm`;
}

export function formatArea(m2: number, unit: UnitSystem, lang: LanguageCode = 'en'): string {
  if (unit === 'in') {
    return `${formatNum(m2 * SQFT_PER_SQM, 1, lang)} sq ft`;
  }
  return `${formatNum(m2, 2, lang)} m²`;
}

export function formatLengthM(meters: number, unit: UnitSystem, lang: LanguageCode = 'en'): string {
  if (unit === 'in') {
    return `${formatNum(meters * FT_PER_M, 1, lang)} ft`;
  }
  return `${formatNum(meters, 1, lang)} m`;
}
