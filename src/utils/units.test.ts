import { describe, expect, it } from 'vitest';
import { formatArea, formatDim, formatDimPair, formatLengthM, mmToUnit, unitToMm } from './units';

describe('Unit conversion (mm / in)', () => {
  it('converts mm <-> inches accurately', () => {
    expect(mmToUnit(254, 'in')).toBe(10);
    expect(unitToMm(48, 'in')).toBe(1219.2);
    expect(unitToMm(96, 'in')).toBe(2438.4);
    expect(mmToUnit(720, 'mm')).toBe(720);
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
});
