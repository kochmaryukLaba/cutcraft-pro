import { LanguageCode, PackingSummary } from '../types';
import { formatNum } from './format';

export type UnitSystem = 'mm' | 'in';

export const MM_PER_INCH = 25.4;
export const SQFT_PER_SQM = 10.7639104;
export const FT_PER_M = 3.2808399;
export const LBS_PER_KG = 2.2046226;

/** fine — точность для толщины и пропила: 0.001" и 0.01 мм. */
export function mmToUnit(mm: number, unit: UnitSystem, fine = false): number {
  if (unit === 'mm') return fine ? Math.round(mm * 100) / 100 : Math.round(mm * 10) / 10;
  return fine ? Math.round((mm / MM_PER_INCH) * 1000) / 1000 : Math.round((mm / MM_PER_INCH) * 100) / 100;
}

export function unitToMm(val: number, unit: UnitSystem, fine = false): number {
  if (fine) return Math.round(val * (unit === 'in' ? MM_PER_INCH : 1) * 1000) / 1000;
  if (unit === 'mm') return Math.round(val * 10) / 10;
  return Math.round(val * MM_PER_INCH * 10) / 10;
}

export function unitSuffix(unit: UnitSystem): string {
  return unit === 'in' ? 'in' : 'mm';
}

export function formatDim(mm: number, unit: UnitSystem, lang: LanguageCode = 'en'): string {
  if (unit === 'in') {
    // Толщина и пропил малы, двух знаков для них не хватает
    return `${formatNum(mm / MM_PER_INCH, mm < 50 ? 3 : 2, lang)}"`;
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

/**
 * Оценка веса деталей (нетто) и полных листов (брутто) по толщине и площади плит.
 * Плотность: HDF (<= 5 мм) ~ 850 кг/м³, ЛДСП/МДФ/фанера ~ 720 кг/м³.
 */
export function estimatePackingWeightKg(packing: PackingSummary): { netKg: number; grossKg: number } {
  let netKg = 0;
  let grossKg = 0;
  for (const m of packing.byMaterial) {
    const density = m.material.thickness <= 5 ? 850 : 720;
    const thicknessM = m.material.thickness / 1000;
    netKg += m.totalUsedAreaM2 * thicknessM * density;
    grossKg += m.totalSheetAreaM2 * thicknessM * density;
  }
  return {
    netKg: Math.round(netKg * 10) / 10,
    grossKg: Math.round(grossKg * 10) / 10,
  };
}

export function formatWeight(kg: number, unit: UnitSystem, lang: LanguageCode = 'en'): string {
  if (unit === 'in') {
    return `${formatNum(kg * LBS_PER_KG, 1, lang)} lbs`;
  }
  return `${formatNum(kg, 1, lang)} kg`;
}
