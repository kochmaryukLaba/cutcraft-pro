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

  const parse = (raw: string) => parsePartsCsv(raw, PRESET_PROJECTS[0].materials, 'mat-ldsp-oak', 'none');

  it('keeps inch marks and line breaks inside names', () => {
    const inch = parse('Shelf 24" deep;500;300;2\nSide;700;400;1');
    expect(inch.skipped).toEqual([]);
    expect(inch.parts.map((p) => [p.name, p.width, p.height])).toEqual([
      ['Shelf 24" deep', 500, 300],
      ['Side', 700, 400],
    ]);
    const multi = parse('"Door\nleft",500,300,2\nBad,x,300,1');
    expect(multi.parts[0]).toMatchObject({ name: 'Door left', width: 500, height: 300, qty: 2 });
    expect(multi.skipped).toEqual([{ line: 3, reason: 'dimensions' }]);
  });

  it('does not lose the rows after an unclosed quote', () => {
    expect(parse('"Broken;500;300;1\nSide;700;400;1').parts.map((p) => p.name)).toEqual(['Side']);
  });

  it('reads thousands separators', () => {
    const res = parse('A;1.200,5;1,100.5;1\nB;1 200;600;1');
    expect(res.parts.map((p) => [p.width, p.height])).toEqual([[1200.5, 1100.5], [1200, 600]]);
  });

  it('does not take a part for a header or for the hardware section', () => {
    const res = parse('Long rail full width;900;100;1\nHardware;500;300;1\nSide;700;400;1');
    expect(res.parts).toHaveLength(3);
  });

  it('escapes formula injection prefixes in exported CSV cells', () => {
    expect(sanitizeCsvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(sanitizeCsvCell('+1234')).toBe("'+1234");
    expect(sanitizeCsvCell('-50')).toBe("'-50");
    expect(sanitizeCsvCell('@cmd')).toBe("'@cmd");
    expect(sanitizeCsvCell('Normal Part')).toBe('Normal Part');
  });
});
