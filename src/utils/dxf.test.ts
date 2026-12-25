import { describe, expect, it } from 'vitest';
import { PRESET_PROJECTS } from '../data/presets';
import { runPacking } from '../engine/packer';
import { buildProjectDxf, buildSheetDxf } from './dxf';

describe('DXF CAD export', () => {
  it('generates R12 DXF with SHEET, PARTS, OFFCUTS, LABELS, and CUTS layers', () => {
    const proj = PRESET_PROJECTS[0];
    const pack = runPacking(proj.materials, proj.parts, proj.cutting);
    const matRes = pack.byMaterial[0];
    const sheet = matRes.sheets[0];

    const dxfMm = buildSheetDxf(sheet, matRes.material, 'mm');
    expect(dxfMm).toContain('AC1009');
    // R12 не знает LWPOLYLINE
    expect(dxfMm).not.toContain('LWPOLYLINE');
    expect(dxfMm).toContain('LAYER\n2\nSHEET');
    expect(dxfMm).toContain('LAYER\n2\nPARTS');
    expect(dxfMm).toContain('LAYER\n2\nOFFCUTS');
    expect(dxfMm).toContain('LAYER\n2\nLABELS');
    expect(dxfMm).toContain('LAYER\n2\nCUTS');
    expect(dxfMm.trimEnd().endsWith('EOF')).toBe(true);

    // Every placed part must have a closed POLYLINE on PARTS layer
    const partPolylines = dxfMm.match(/\nPOLYLINE\n8\nPARTS/g) ?? [];
    expect(partPolylines).toHaveLength(sheet.parts.length);
  });

  it('converts coordinates to inches and labels them when unit is "in"', () => {
    const proj = PRESET_PROJECTS[0];
    const pack = runPacking(proj.materials, proj.parts, proj.cutting);
    const matRes = pack.byMaterial[0];
    const sheet = matRes.sheets[0];

    const dxfIn = buildSheetDxf(sheet, matRes.material, 'in');
    expect(dxfIn).toContain('(110.236x81.496 in)');
    // 2800 mm / 25.4 = 110.236 in
    expect(dxfIn).toContain('110.236');
  });

  it('exports all sheets of a project side-by-side in one multi-sheet DXF', () => {
    const proj = PRESET_PROJECTS[0];
    const pack = runPacking(proj.materials, proj.parts, proj.cutting);
    const dxfAll = buildProjectDxf(pack, 'mm');
    const partPolylines = dxfAll.match(/\nPOLYLINE\n8\nPARTS/g) ?? [];
    expect(partPolylines).toHaveLength(pack.totalPartsPlaced);
    expect(dxfAll.trimEnd().endsWith('EOF')).toBe(true);
  });
});
