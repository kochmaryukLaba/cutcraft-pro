import { describe, expect, it } from 'vitest';
import { PRESET_PROJECTS } from '../data/presets';
import { runPacking } from '../engine/packer';
import { calculateEconomics } from '../engine/economics';
import { buildProjectCsv, parsePartsCsv, sanitizeCsvCell } from './csv';

describe('CSV export & import round-trip', () => {
  it('round-trips exported project CSV preserving material, rotation, and edges', () => {
    const project = PRESET_PROJECTS[0];
    const packing = runPacking(project.materials, project.parts, project.cutting);
    const econ = calculateEconomics(packing, project.parts, project.hardware, project.economics);

    const csv = buildProjectCsv(project, packing, econ, 'USD');
    const parsed = parsePartsCsv(csv, project.materials, project.materials[0].id, 'none');

    expect(parsed.skipped).toHaveLength(0);
    expect(parsed.parts).toHaveLength(project.parts.length);
    parsed.parts.forEach((p, i) => {
      const orig = project.parts[i];
      expect(p.name).toBe(orig.name);
      expect(p.materialId).toBe(orig.materialId);
      expect(p.width).toBe(orig.width);
      expect(p.height).toBe(orig.height);
      expect(p.qty).toBe(orig.qty);
      expect(p.allowRotate).toBe(orig.allowRotate);
      expect(p.edges).toEqual(orig.edges);
    });
  });

  it('parses decimal commas, quoted names with commas, BOM, and reports skipped lines', () => {
    const raw =
      '\uFEFF"Door, Left"; 720,5; 596,5; 2\n' +
      'Bad Row; abc; 300; 1\n' +
      'Short Row; 500\n' +
      'Shelf; 566; 510; 4\n';

    const parsed = parsePartsCsv(raw, PRESET_PROJECTS[0].materials, 'mat-ldsp-oak', 'pvc20');
    expect(parsed.parts).toHaveLength(2);
    expect(parsed.parts[0].name).toBe('Door, Left');
    expect(parsed.parts[0].width).toBe(720.5);
    expect(parsed.parts[0].height).toBe(596.5);
    expect(parsed.parts[0].qty).toBe(2);
    expect(parsed.skipped).toEqual([
      { line: 2, reason: 'dimensions' },
      { line: 3, reason: 'columns' },
    ]);
  });

  it('escapes formula injection prefixes in exported CSV cells', () => {
    expect(sanitizeCsvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(sanitizeCsvCell('+1234')).toBe("'+1234");
    expect(sanitizeCsvCell('-50')).toBe("'-50");
    expect(sanitizeCsvCell('@cmd')).toBe("'@cmd");
    expect(sanitizeCsvCell('Normal Part')).toBe('Normal Part');
  });
});
