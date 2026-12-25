import { describe, expect, it } from 'vitest';
import { PRESET_PROJECTS } from '../data/presets';
import { CabinetSpec, CabinetType, generateCabinetModule } from './cabinetGenerator';

const [oak, mdf, hdf] = PRESET_PROJECTS[0].materials;
const materials = [oak, mdf, hdf];

const spec = (patch: Partial<CabinetSpec> = {}): CabinetSpec => ({
  type: 'drawer-unit',
  label: 'Unit',
  width: 800,
  height: 820,
  depth: 500,
  shelves: 0,
  drawers: 4,
  doors: 0,
  corpusMaterialId: oak.id,
  facadeMaterialId: mdf.id,
  backMaterialId: hdf.id,
  ...patch,
});

const find = (s: CabinetSpec, name: string) =>
  generateCabinetModule(s, materials).parts.find((p) => p.name.includes(name));

const DEFAULTS: Record<CabinetType, Partial<CabinetSpec>> = {
  'base-cabinet': { width: 600, height: 720, depth: 560, shelves: 1, drawers: 0, doors: 1 },
  'wall-cabinet': { width: 800, height: 900, depth: 320, shelves: 2, drawers: 0, doors: 2 },
  'drawer-unit': {},
  wardrobe: { width: 1000, height: 2200, depth: 580, shelves: 4, drawers: 0, doors: 2 },
  desk: { width: 1400, height: 750, depth: 700, drawers: 0 },
};

describe('cabinet generator', () => {
  it.each(Object.keys(DEFAULTS) as CabinetType[])('%s default is valid', (type) => {
    const res = generateCabinetModule(spec({ type, ...DEFAULTS[type] }), materials);
    expect(res.errors).toEqual([]);
    expect(res.warnings).toEqual([]);
    expect(res.parts.length).toBeGreaterThan(0);
    expect(res.parts.every((p) => p.width > 0 && p.height > 0 && p.qty > 0)).toBe(true);
  });

  it('puts 2 mm edging on the long front side of side panels', () => {
    const side = find(spec(), 'Side Panel')!;
    expect([side.width, side.height]).toEqual([820, 500]);
    expect(side.edges).toEqual({ top: 'pvc20', bottom: 'none', left: 'pvc04', right: 'pvc04' });
  });

  it('fixes the same edging in demo side panels', () => {
    for (const id of ['p1', 'p6', 'p9']) {
      expect(PRESET_PROJECTS[0].parts.find((p) => p.id === id)!.edges.top).toBe('pvc20');
      expect(PRESET_PROJECTS[0].parts.find((p) => p.id === id)!.edges.left).toBe('pvc04');
    }
  });

  it('makes complete drawers: bottoms, handles and stock slide lengths', () => {
    const res = generateCabinetModule(spec(), materials);
    const bottom = res.parts.find((p) => p.name.includes('Drawer Bottom'))!;
    expect(bottom.qty).toBe(4);
    expect(bottom.materialId).toBe(hdf.id);
    expect(res.hardware.find((h) => h.category === 'handles')!.qty).toBe(4);
    expect(res.hardware.find((h) => h.category === 'slides')!.name).toContain('400mm');
    expect(res.parts.find((p) => p.name.includes('Drawer Side'))!.width).toBe(400);
  });

  it('warns when there is no material for drawer bottoms', () => {
    const res = generateCabinetModule(spec({ backMaterialId: '' }), materials);
    expect(res.warnings).toEqual(['no-drawer-bottom']);
  });

  it('rejects drawers that do not fit', () => {
    expect(generateCabinetModule(spec({ depth: 220 }), materials).errors).toContain('drawer-depth');
    const low = generateCabinetModule(spec({ height: 400, drawers: 8 }), materials);
    expect(low.errors).toContain('drawer-height');
    expect(low.parts).toEqual([]);
  });

  it('never makes doors over drawers', () => {
    const s = spec({ type: 'base-cabinet', drawers: 3, doors: 1 });
    expect(find(s, 'Door')).toBeUndefined();
    expect(find(s, 'Drawer Front')).toBeDefined();
  });

  it('locks rotation of grained decks and shelves', () => {
    const s = spec({ type: 'base-cabinet', ...DEFAULTS['base-cabinet'] });
    expect(find(s, 'Bottom Deck')!.allowRotate).toBe(false);
    expect(find(s, 'Shelf')!.allowRotate).toBe(false);
    expect(find({ ...s, corpusMaterialId: mdf.id }, 'Shelf')!.allowRotate).toBe(true);
  });
});
