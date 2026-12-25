import { describe, expect, it } from 'vitest';
import { PRESET_PROJECTS } from '../data/presets';
import {
  normalizeProject,
  createNewProject,
  getNextOrderNumber,
  mergeHarvestedRemnants,
} from './normalizeProject';
import { StockRemnant } from '../types';

describe('normalizeProject (2.1)', () => {
  it('returns null for non-objects or missing materials/parts arrays', () => {
    expect(normalizeProject(null)).toBeNull();
    expect(normalizeProject(undefined)).toBeNull();
    expect(normalizeProject('string')).toBeNull();
    expect(normalizeProject([])).toBeNull();
    expect(normalizeProject({})).toBeNull();
    expect(normalizeProject({ materials: [] })).toBeNull();
    expect(normalizeProject({ materials: [], parts: 'not-array' })).toBeNull();
  });

  it('fills missing cutting, economics, hardware, and proposal with safe defaults', () => {
    const partial = {
      id: 'imp-1',
      name: 'Minimal Project',
      materials: [{ id: 'm1', name: 'Oak', width: 2800, height: 2070, pricePerSheet: 80 }],
      parts: [{ id: 'p1', name: 'Side', materialId: 'm1', width: 720, height: 560, qty: 2 }],
    };
    const res = normalizeProject(partial);
    expect(res).not.toBeNull();
    expect(res!.cutting.machine).toBe('saw');
    expect(res!.cutting.kerf).toBeGreaterThanOrEqual(0);
    expect(res!.economics.taxMode).toBe('sales8');
    expect(res!.hardware).toEqual([]);
    expect(res!.proposal.clientName).toBe('');
    expect(res!.proposal.notes).toBe('');
    expect(res!.parts[0].edges).toEqual({
      top: 'none',
      bottom: 'none',
      left: 'none',
      right: 'none',
    });
  });

  it('sanitizes invalid enums, NaN/Infinity, negative numbers, and colors', () => {
    const dirty = {
      id: 'd1',
      name: 'Dirty',
      status: 'bogus-status',
      materials: [
        {
          id: 'm1',
          name: 'Mat',
          thickness: -5,
          width: NaN,
          height: Infinity,
          pricePerSheet: -100,
          color: 'not-a-color',
        },
      ],
      parts: [
        {
          id: 'p1',
          name: 'Part',
          materialId: 'm1',
          width: 500,
          height: 300,
          qty: 1.7,
          edges: { top: 'invalid', bottom: 'pvc20', left: null, right: 'pvc04' },
        },
      ],
      cutting: { machine: 'laser', strategy: 'magic', kerf: -3, trim: 9999 },
      economics: { taxMode: 'usn6', markupPercent: NaN, discountPercent: 500 },
      proposal: { prepaymentPercent: 150, warrantyMonths: 0, accentColor: 'javascript:alert(1)' },
    };
    const res = normalizeProject(dirty)!;
    expect(res.status).toBe('draft');
    expect(res.materials[0].thickness).toBeGreaterThan(0);
    expect(res.materials[0].width).toBeGreaterThan(0);
    expect(res.materials[0].height).toBeGreaterThan(0);
    expect(res.materials[0].pricePerSheet).toBe(0);
    expect(res.materials[0].color).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(res.parts[0].qty).toBe(2);
    expect(res.parts[0].edges).toEqual({
      top: 'none',
      bottom: 'pvc20',
      left: 'none',
      right: 'pvc04',
    });
    expect(res.cutting.machine).toBe('saw');
    expect(res.cutting.strategy).toBe('auto');
    expect(res.cutting.kerf).toBe(0);
    expect(res.economics.taxMode).toBe('sales8');
    expect(res.economics.discountPercent).toBeLessThanOrEqual(100);
    expect(res.proposal.prepaymentPercent).toBe(100);
    expect(res.proposal.warrantyMonths).toBe(0);
    expect(res.proposal.accentColor).toMatch(/^#[0-9a-fA-F]{6}$/);
  });

  it('preserves 0 prepayment and 0 warranty', () => {
    const res = normalizeProject({
      ...PRESET_PROJECTS[0],
      proposal: { ...PRESET_PROJECTS[0].proposal, prepaymentPercent: 0, warrantyMonths: 0 },
    })!;
    expect(res.proposal.prepaymentPercent).toBe(0);
    expect(res.proposal.warrantyMonths).toBe(0);
  });
});

describe('createNewProject & getNextOrderNumber (2.4)', () => {
  it('generates next sequential order number for the current year', () => {
    const year = new Date().getFullYear();
    const existing = [
      { ...PRESET_PROJECTS[0], proposal: { ...PRESET_PROJECTS[0].proposal, orderNumber: `NC-${year}-0041` } },
      { ...PRESET_PROJECTS[1], proposal: { ...PRESET_PROJECTS[1].proposal, orderNumber: `NC-${year}-0042` } },
    ];
    expect(getNextOrderNumber(existing)).toBe(`NC-${year}-0043`);
  });

  it('copies only company details and leaves client & notes empty', () => {
    const fresh = createNewProject(PRESET_PROJECTS, PRESET_PROJECTS[0].proposal);
    expect(fresh.proposal.companyName).toBe(PRESET_PROJECTS[0].proposal.companyName);
    expect(fresh.proposal.companyEmail).toBe(PRESET_PROJECTS[0].proposal.companyEmail);
    expect(fresh.proposal.clientName).toBe('');
    expect(fresh.proposal.clientPhone).toBe('');
    expect(fresh.proposal.notes).toBe('');
  });
});

describe('mergeHarvestedRemnants (2.5)', () => {
  it('replaces existing remnants from the same project instead of duplicating', () => {
    const existing: StockRemnant[] = [
      {
        id: 'old-1',
        materialCode: 'H1180',
        materialName: 'Oak',
        thickness: 16,
        width: 1000,
        height: 600,
        areaM2: 0.6,
        estimatedValueUsd: 8,
        sourceOrder: 'NC-2026-0418',
        sourceProjectId: 'kitchen-loft',
        addedAt: '2026-12-20',
      },
      {
        id: 'other-1',
        materialCode: 'U702',
        materialName: 'Cashmere',
        thickness: 16,
        width: 900,
        height: 600,
        areaM2: 0.54,
        estimatedValueUsd: 7,
        sourceOrder: 'NC-2026-0422',
        sourceProjectId: 'wardrobe-scandi',
        addedAt: '2026-12-21',
      },
    ];
    const incoming: StockRemnant[] = [
      {
        id: 'new-1',
        materialCode: 'H1180',
        materialName: 'Oak',
        thickness: 16,
        width: 1200,
        height: 700,
        areaM2: 0.84,
        estimatedValueUsd: 11,
        sourceOrder: 'NC-2026-0418',
        sourceProjectId: 'kitchen-loft',
        addedAt: '2026-12-25',
      },
    ];
    const merged = mergeHarvestedRemnants(existing, incoming, 'kitchen-loft', 'NC-2026-0418');
    expect(merged).toHaveLength(2);
    expect(merged.map((r) => r.id)).toEqual(['new-1', 'other-1']);
  });
});

describe('imported ids', () => {
  it('makes duplicate row ids unique so one edit never changes two rows', () => {
    const demo = PRESET_PROJECTS[0];
    const res = normalizeProject({
      ...demo,
      parts: [demo.parts[0], demo.parts[0], { ...demo.parts[0], id: `${demo.parts[0].id}-2` }],
    })!;
    expect(new Set(res.parts.map((p) => p.id)).size).toBe(3);
  });
});
