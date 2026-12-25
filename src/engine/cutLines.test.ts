import { describe, expect, it } from 'vitest';
import { DEFAULT_CUTTING, PRESET_PROJECTS } from '../data/presets';
import { PartItem, SheetLayout } from '../types';
import { runPacking } from './packer';

const EPS = 0.1;
type Box = { x0: number; y0: number; x1: number; y1: number };

/** Распиливает лист по линиям, как это сделает станок, и возвращает куски. */
function saw(sheet: SheetLayout, kerf: number): Box[] {
  let pieces: Box[] = [
    { x0: sheet.trim, y0: sheet.trim, x1: sheet.width - sheet.trim, y1: sheet.height - sheet.trim },
  ];
  for (const c of sheet.cutLines ?? []) {
    const v = c.orientation === 'V';
    const at = v ? c.x1 : c.y1;
    const [lo, hi, from, to] = v
      ? (['x0', 'x1', c.y1, c.y2] as const)
      : (['y0', 'y1', c.x1, c.x2] as const);
    const [sideLo, sideHi] = v ? (['y0', 'y1'] as const) : (['x0', 'x1'] as const);
    const idx = pieces.findIndex(
      (p) =>
        at >= p[lo] - kerf / 2 - EPS && at <= p[hi] + kerf / 2 + EPS &&
        Math.abs(p[sideLo] - from) < EPS && Math.abs(p[sideHi] - to) < EPS
    );
    expect(idx, 'cut must run through a whole piece').toBeGreaterThanOrEqual(0);
    const p = pieces[idx];
    pieces = [
      ...pieces.filter((_, i) => i !== idx),
      { ...p, [hi]: Math.min(p[hi], at - kerf / 2) },
      { ...p, [lo]: Math.max(p[lo], at + kerf / 2) },
    ].filter((b) => b.x1 - b.x0 > EPS && b.y1 - b.y0 > EPS);
  }
  return pieces;
}

function checkSheet(sheet: SheetLayout, kerf: number) {
  const pieces = saw(sheet, kerf);
  const match = (r: { x: number; y: number; width: number; height: number }, tol: number) =>
    pieces.some(
      (p) =>
        p.x0 <= r.x + EPS && p.y0 <= r.y + EPS &&
        p.x1 >= r.x + r.width - EPS && p.y1 >= r.y + r.height - EPS &&
        p.x1 - p.x0 <= r.width + tol && p.y1 - p.y0 <= r.height + tol
    );
  for (const part of sheet.parts) expect(match(part, 1 + EPS), part.code).toBe(true);
  for (const rem of sheet.remnants) expect(match(rem, 2 + EPS), 'offcut in one piece').toBe(true);
}

describe('saw cut lines', () => {
  it('cut every part and offcut of the demo orders to size', () => {
    for (const p of PRESET_PROJECTS) {
      for (const m of runPacking(p.materials, p.parts, p.cutting).byMaterial) {
        for (const sheet of m.sheets) checkSheet(sheet, p.cutting.kerf);
      }
    }
  });

  it('cut every part and offcut to size on random layouts', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const demo = PRESET_PROJECTS[0];
    for (let run = 0; run < 400; run++) {
      const kerf = [0, 3.2, 4][run % 3];
      const parts: PartItem[] = Array.from({ length: 3 + Math.floor(rnd() * 10) }, (_, i) => ({
        ...demo.parts[0],
        id: `p${i}`,
        width: 80 + Math.floor(rnd() * 900),
        height: 80 + Math.floor(rnd() * 700),
        qty: 1 + Math.floor(rnd() * 4),
        allowRotate: rnd() < 0.6,
      }));
      const res = runPacking([demo.materials[0]], parts, {
        ...DEFAULT_CUTTING,
        machine: 'saw',
        kerf,
        trim: run % 2 ? 10 : 0,
      });
      for (const sheet of res.byMaterial[0].sheets) checkSheet(sheet, kerf);
    }
  });
});
