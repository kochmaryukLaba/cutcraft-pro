import { describe, expect, it } from 'vitest';
import { PRESET_PROJECTS } from '../data/presets';
import { runPacking } from '../engine/packer';
import {
  estimatePackingWeightKg,
  formatArea,
  formatDim,
  formatDimPair,
  formatLengthM,
  formatWeight,
  mmToUnit,
  unitToMm,
} from './units';

describe('Unit conversion (mm / in)', () => {
  it('converts mm <-> inches accurately', () => {
    expect(mmToUnit(254, 'in')).toBe(10);
    expect(unitToMm(48, 'in')).toBe(1219.2);
    expect(unitToMm(96, 'in')).toBe(2438.4);
    expect(mmToUnit(720, 'mm')).toBe(720);
  });

  it('keeps US kerf and thickness exact', () => {
    expect(unitToMm(0.125, 'in', true)).toBe(3.175);
    expect(mmToUnit(3.175, 'in', true)).toBe(0.125);
    expect(unitToMm(0.75, 'in', true)).toBe(19.05);
    expect(formatDim(3.175, 'in')).toBe('0.125"');
    expect(mmToUnit(unitToMm(48, 'in'), 'in')).toBe(48);
  });

  it('formats dimensions, areas, and linear lengths in both unit systems', () => {
    expect(formatDim(254, 'in')).toBe('10"');
    expect(formatDim(720, 'mm')).toBe('720 mm');
    expect(formatDimPair(2438.4, 1219.2, 'in')).toBe('96" × 48"');
    expect(formatArea(1, 'in')).toBe('10.8 sq ft');
    expect(formatArea(2.5, 'mm')).toBe('2.5 m²');
    expect(formatLengthM(10, 'in')).toBe('32.8 ft');
    expect(formatLengthM(10, 'mm')).toBe('10 m');
  });

  it('estimates order net/gross weight and formats kg / lbs', () => {
    const proj = PRESET_PROJECTS[0];
    const pack = runPacking(proj.materials, proj.parts, proj.cutting);
    const { netKg, grossKg } = estimatePackingWeightKg(pack);
    expect(netKg).toBeGreaterThan(50);
    expect(grossKg).toBeGreaterThan(netKg);
    expect(formatWeight(100, 'mm')).toBe('100 kg');
    expect(formatWeight(100, 'in')).toBe('220.5 lbs');
  });
});
