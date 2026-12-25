import { describe, expect, it } from 'vitest';
import { PRESET_PROJECTS } from '../data/presets';
import { calculateEconomics } from '../engine/economics';
import { runPacking } from '../engine/packer';
import { PackingSummary, ProjectData, StockRemnant } from '../types';
import { parsePartsCsv } from './csv';
import { normalizeProject, stockForProject } from './normalizeProject';

const project: ProjectData = {
  ...PRESET_PROJECTS[0],
  cutting: { ...PRESET_PROJECTS[0].cutting, useStockRemnants: true },
};
const order = project.proposal.orderNumber;

function pack(stock: StockRemnant[], reserved: StockRemnant[] = []) {
  return runPacking(
    project.materials,
    project.parts,
    project.cutting,
    stockForProject(stock, project.id, order, reserved)
  );
}
const price = (p: PackingSummary) =>
  calculateEconomics(p, project.parts, project.hardware, project.economics).clientPrice;

function offcuts(source: string): StockRemnant[] {
  return pack([]).byMaterial.flatMap((m) =>
    m.sheets.flatMap((sh) =>
      sh.remnants.map((r, i) => ({
        ...r,
        id: `${m.material.code}-${sh.sheetIndex}-${i}`,
        materialCode: m.material.code,
        materialName: m.material.name,
        thickness: m.material.thickness,
        estimatedValueUsd: 5,
        sourceOrder: 'NC-X',
        sourceProjectId: source,
        addedAt: '2026-12-25',
      }))
    )
  );
}

describe('offcut stock', () => {
  it('never nests an order on its own offcuts', () => {
    expect(pack(offcuts(project.id)).usedStockIds).toEqual([]);
    const legacy = offcuts('').map((r) => ({ ...r, sourceProjectId: undefined, sourceOrder: order }));
    expect(pack(legacy).usedStockIds).toEqual([]);
  });

  it('keeps layout and price after the used offcuts are deducted', () => {
    const stock = offcuts('other');
    const before = pack(stock);
    expect(before.usedStockIds.length).toBeGreaterThan(0);
    const used = stock.filter((r) => before.usedStockIds.includes(r.id));
    const after = pack(stock.filter((r) => !used.includes(r)), used);
    expect(after.byMaterial).toEqual(before.byMaterial);
    expect(price(after)).toBe(price(before));
  });

  it('saves reserved offcuts with the order', () => {
    const reservedStock = offcuts('other');
    const saved = JSON.parse(JSON.stringify({ ...project, reservedStock }));
    expect(normalizeProject(saved)!.reservedStock).toHaveLength(reservedStock.length);
  });
});

describe('CSV size limits', () => {
  it('reports rows over the limit instead of changing quantities', () => {
    const { parts, skipped } = parsePartsCsv(
      'Side,500,300,900\nHuge,500,300,20000\nTop,500,300,2',
      project.materials,
      project.materials[0].id,
      'none'
    );
    expect(parts.map((p) => p.qty)).toEqual([900, 2]);
    expect(skipped).toEqual([{ line: 2, reason: 'limit' }]);
  });
});
