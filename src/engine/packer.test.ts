import { describe, expect, it } from 'vitest';
import { DEFAULT_CUTTING, FIRST_DEMO_ID, PRESET_PROJECTS } from '../data/presets';
import {
  CuttingSettings,
  MaterialSheet,
  PackingStrategy,
  PartEdges,
  PartItem,
  PlacedPart,
  SheetLayout,
} from '../types';
import { getCutDimensions, runPacking } from './packer';

const NO_EDGES: PartEdges = { top: 'none', bottom: 'none', left: 'none', right: 'none' };
const EPS = 1e-6;

const material: MaterialSheet = {
  id: 'm',
  name: 'Test board',
  code: 'T-16',
  thickness: 16,
  width: 2800,
  height: 2070,
  pricePerSheet: 78,
  hasGrain: false,
  color: '#ffffff',
  edgeColor: '#ffffff',
};

const part = (patch: Partial<PartItem> = {}): PartItem => ({
  id: 'p',
  name: 'Part',
  materialId: 'm',
  width: 600,
  height: 400,
  qty: 1,
  allowRotate: true,
  edges: NO_EDGES,
  ...patch,
});

const cutting = (patch: Partial<CuttingSettings> = {}): CuttingSettings => ({
  ...DEFAULT_CUTTING,
  ...patch,
});

function seededRandom(seed: number): () => number {
  let state = seed;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

function randomParts(rnd: () => number): PartItem[] {
  return Array.from({ length: 8 }, (_, i) =>
    part({
      id: `p${i}`,
      width: 100 + Math.floor(rnd() * 90) * 10,
      height: 80 + Math.floor(rnd() * 60) * 10,
      qty: 1 + Math.floor(rnd() * 4),
    })
  );
}

/** Число деталей за опиловкой и пар деталей с зазором меньше пропила. */
function countViolations(sheet: SheetLayout, kerf: number): number {
  let bad = 0;
  const ps = sheet.parts;
  for (const p of ps) {
    if (
      p.x < sheet.trim - EPS ||
      p.y < sheet.trim - EPS ||
      p.x + p.width > sheet.width - sheet.trim + EPS ||
      p.y + p.height > sheet.height - sheet.trim + EPS
    ) {
      bad++;
    }
  }
  for (let i = 0; i < ps.length; i++) {
    for (let j = i + 1; j < ps.length; j++) {
      const a = ps[i];
      const b = ps[j];
      const dx = Math.max(a.x - b.x - b.width, b.x - a.x - a.width);
      const dy = Math.max(a.y - b.y - b.height, b.y - a.y - a.height);
      if (Math.max(dx, dy) < kerf - EPS) bad++;
    }
  }
  return bad;
}

/** Раскладку можно распилить только сквозными резами. */
function isGuillotine(parts: PlacedPart[]): boolean {
  if (parts.length <= 1) return true;
  for (const [pos, size] of [['x', 'width'], ['y', 'height']] as const) {
    const sorted = [...parts].sort((a, b) => a[pos] - b[pos]);
    let end = sorted[0][pos] + sorted[0][size];
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i][pos] >= end - EPS) {
        return isGuillotine(sorted.slice(0, i)) && isGuillotine(sorted.slice(i));
      }
      end = Math.max(end, sorted[i][pos] + sorted[i][size]);
    }
  }
  return false;
}

const STRATEGIES: PackingStrategy[] = ['auto', 'maxrects-bssf', 'maxrects-baf', 'guillotine'];

describe('kerf and sheet bounds', () => {
  for (const machine of ['saw', 'nesting'] as const) {
    it.each(STRATEGIES)(`${machine} / %s keeps the kerf on 300 random orders`, (strategy) => {
      const rnd = seededRandom(1);
      let bad = 0;
      let misplaced = 0;
      for (let n = 0; n < 300; n++) {
        const parts = randomParts(rnd);
        const res = runPacking([material], parts, cutting({ strategy, machine }));
        const sheets = res.byMaterial[0].sheets;
        bad += sheets.reduce((s, sh) => s + countViolations(sh, 4), 0);
        const expected = parts.reduce((s, p) => s + p.qty, 0);
        if (sheets.reduce((s, sh) => s + sh.parts.length, 0) !== expected) misplaced++;
      }
      expect(bad).toBe(0);
      expect(misplaced).toBe(0);
    });
  }

  it('keeps offcuts inside the sheet and a kerf away from parts', () => {
    const rnd = seededRandom(7);
    let bad = 0;
    for (let n = 0; n < 200; n++) {
      const res = runPacking([material], randomParts(rnd), cutting({ machine: 'nesting' }));
      for (const sh of res.byMaterial[0].sheets) {
        const asParts = sh.remnants.map((r) => ({ ...sh.parts[0], ...r }));
        bad += countViolations({ ...sh, parts: [...sh.parts, ...asParts] }, 4);
      }
    }
    expect(bad).toBe(0);
  });
});

describe('machine type', () => {
  it('panel saw gets only guillotine layouts, whatever strategy is stored', () => {
    const rnd = seededRandom(3);
    let bad = 0;
    for (let n = 0; n < 300; n++) {
      const strategy = STRATEGIES[n % STRATEGIES.length];
      const res = runPacking([material], randomParts(rnd), cutting({ machine: 'saw', strategy }));
      bad += res.byMaterial[0].sheets.filter((s) => !isGuillotine(s.parts)).length;
    }
    expect(bad).toBe(0);
  });

  it('demo projects are sawable by default without extra sheets', () => {
    const totals = PRESET_PROJECTS.map((p) => {
      const res = runPacking(p.materials, p.parts, p.cutting);
      for (const m of res.byMaterial) {
        for (const sh of m.sheets) {
          expect(isGuillotine(sh.parts)).toBe(true);
          expect(countViolations(sh, p.cutting.kerf)).toBe(0);
        }
      }
      return res.totalSheets;
    });
    expect(totals).toEqual([7, 5, 11]);
  });

  it('treats projects saved before the setting existed as panel saw', () => {
    const { machine: _machine, ...legacy } = cutting({ strategy: 'maxrects-baf' });
    const res = runPacking([material], [part({ qty: 9 })], legacy as CuttingSettings);
    expect(res.byMaterial[0].strategyUsed).toContain('Guillotine');
  });
});

describe('rotation', () => {
  const tall = part({ width: 500, height: 2500, allowRotate: false });

  it('respects the rotation lock on boards without grain', () => {
    const res = runPacking([material], [tall], cutting());
    expect(res.totalPartsPlaced).toBe(0);
    expect(res.totalUnplaced).toBe(1);
  });

  it('ignores the lock only when grain is switched off for a grained board', () => {
    const grained = { ...material, hasGrain: true };
    expect(runPacking([grained], [tall], cutting({ respectGrain: true })).totalUnplaced).toBe(1);
    expect(runPacking([grained], [tall], cutting({ respectGrain: false })).totalUnplaced).toBe(0);
  });

  it('keeps original edges next to original size for rotated parts', () => {
    const edges: PartEdges = { top: 'pvc20', bottom: 'none', left: 'pvc04', right: 'none' };
    const res = runPacking([material], [part({ width: 500, height: 2500, edges })], cutting());
    const placed = res.byMaterial[0].sheets[0].parts[0];
    expect(placed.rotated).toBe(true);
    expect(placed.origEdges).toEqual(edges);
    expect(placed.edges).toEqual({ top: 'pvc04', right: 'pvc20', bottom: 'none', left: 'none' });
  });
});

describe('unplaced parts', () => {
  it('counts pieces and reports the reason', () => {
    const res = runPacking(
      [material],
      [part({ id: 'big', width: 3500, height: 900, qty: 5 }), part({ id: 'lost', materialId: 'gone', qty: 3 })],
      cutting()
    );
    expect(res.totalUnplaced).toBe(8);
    expect(res.unplaced.map((u) => [u.part.id, u.reason])).toEqual([
      ['big', 'oversize'],
      ['lost', 'no-material'],
    ]);
  });

  it('rejects parts instead of overflowing the sheet when trim leaves no usable area', () => {
    const small: MaterialSheet = { ...material, width: 500, height: 500 };
    const tiny = part({ id: 'tiny', width: 80, height: 80, qty: 1 });
    const res = runPacking([small], [tiny], cutting({ trim: 300 }));
    expect(res.totalPartsPlaced).toBe(0);
    expect(res.totalUnplaced).toBe(1);
  });
});

describe('edge thickness mode (cut vs finished)', () => {
  it('deducts edge thickness from matching axes in finished mode and preserves finished dimensions', () => {
    const p = part({
      width: 720,
      height: 560,
      edges: { top: 'pvc20', bottom: 'none', left: 'pvc04', right: 'pvc04' },
    });
    expect(getCutDimensions(p, 'cut')).toEqual({ cutW: 720, cutH: 560 });
    // top (2mm) reduces height -> 558; left+right (0.4+0.4) reduce width -> 719.2
    expect(getCutDimensions(p, 'finished')).toEqual({ cutW: 719.2, cutH: 558 });

    const res = runPacking([material], [p], cutting({ edgeThicknessMode: 'finished' }));
    const placed = res.byMaterial[0].sheets[0].parts[0];
    expect(placed.origWidth).toBe(719.2);
    expect(placed.origHeight).toBe(558);
    expect(placed.finishedWidth).toBe(720);
    expect(placed.finishedHeight).toBe(560);
  });
});

describe('warehouse stock offcuts first (5.4)', () => {
  it('places fitting parts onto matching stock remnants before buying full sheets', () => {
    const stock = [
      {
        id: 'rem-oak-1',
        materialCode: material.code,
        materialName: material.name,
        thickness: material.thickness,
        width: 1200,
        height: 800,
        areaM2: 0.96,
        estimatedValueUsd: 12,
        sourceOrder: 'OLD-1',
        addedAt: '2026-12-20',
      },
    ];
    const parts = [part({ id: 'p1', width: 550, height: 350, qty: 2 })];

    const res = runPacking([material], parts, cutting({ useStockRemnants: true }), stock);
    expect(res.stockSheetsUsed).toBe(1);
    expect(res.usedStockIds).toEqual(['rem-oak-1']);
    expect(res.totalSheets).toBe(1);
    expect(res.byMaterial[0].sheets[0].isFromStock).toBe(true);
    expect(res.byMaterial[0].sheets[0].parts).toHaveLength(2);
  });

  it('compares strategies and the baseline on the same parts when stock is used', () => {
    const stock = [{
      id: 'r1', materialCode: 'H1180 ST37', materialName: 'Oak', thickness: 16, width: 1420, height: 890,
      areaM2: 1.26, estimatedValueUsd: 11, sourceOrder: 'X', addedAt: '2026-12-18',
    }];
    const demo = PRESET_PROJECTS[0];
    const res = runPacking(demo.materials, demo.parts, { ...demo.cutting, useStockRemnants: true }, stock);
    const oak = res.byMaterial[0];
    expect(oak.sheets[0].isFromStock).toBe(true);
    // Одни и те же детали: занятая площадь = листы × процент
    const used = oak.benchmarks.map((b) => b.sheetsCount * b.utilizationPercent);
    used.forEach((u) => expect(u).toBeCloseTo(used[0], 6));
  });

  it('shows a real saving on the first demo order', () => {
    const demo = PRESET_PROJECTS.find((p) => p.id === FIRST_DEMO_ID)!;
    const res = runPacking(demo.materials, demo.parts, demo.cutting);
    expect(res.totalUnplaced).toBe(0);
    expect(res.totalSheets).toBe(11);
    expect(res.totalSavedSheets).toBe(3);
  });

  it('generates non-intersecting numbered guillotine cut lines in saw mode', () => {
    const project = PRESET_PROJECTS[0];
    const res = runPacking(project.materials, project.parts, {
      ...project.cutting,
      machine: 'saw',
      strategy: 'auto',
    });
    for (const matRes of res.byMaterial) {
      for (const sh of matRes.sheets) {
        expect(sh.cutLines).toBeDefined();
        const cuts = sh.cutLines ?? [];
        if (sh.parts.length >= 2) {
          expect(cuts.length).toBeGreaterThan(0);
        }
        cuts.forEach((c, idx) => {
          expect(c.order).toBe(idx + 1);
          // Ни одна линия реза не должна рассекать деталь насквозь
          for (const p of sh.parts) {
            if (c.orientation === 'V') {
              const overlapsY = c.y1 < p.y + p.height - 0.1 && c.y2 > p.y + 0.1;
              if (overlapsY) {
                expect(c.x1 <= p.x + 0.1 || c.x1 >= p.x + p.width - 0.1).toBe(true);
              }
            } else {
              const overlapsX = c.x1 < p.x + p.width - 0.1 && c.x2 > p.x + 0.1;
              if (overlapsX) {
                expect(c.y1 <= p.y + 0.1 || c.y1 >= p.y + p.height - 0.1).toBe(true);
              }
            }
          }
        });
      }
    }
  });
});
