import { HardwareItem, MaterialSheet, PartItem } from '../types';

export type CabinetType = 'base-cabinet' | 'wall-cabinet' | 'drawer-unit' | 'wardrobe' | 'desk';

export interface CabinetSpec {
  type: CabinetType;
  label: string;
  width: number;
  height: number;
  depth: number;
  shelves: number;
  drawers: number;
  doors: number;
  corpusMaterialId: string;
  facadeMaterialId: string;
  backMaterialId: string;
}

export type CabinetError = 'drawer-depth' | 'drawer-height';
export type CabinetWarning = 'no-drawer-bottom';

export interface GeneratedModuleResult {
  parts: PartItem[];
  hardware: HardwareItem[];
  /** При ошибках детали не создаются. */
  errors: CabinetError[];
  warnings: CabinetWarning[];
}

const SLIDE_LENGTHS = [500, 450, 400, 350, 300, 250];
/** Запас глубины корпуса за направляющей. */
const SLIDE_DEPTH_RESERVE = 60;
const MIN_DRAWER_FRONT_H = 120;
/** Дно входит в паз 8 мм с зазором 1 мм на каждую сторону. */
const DRAWER_BOTTOM_INSERT = 7;

/** Размеры, по которым считаются и детали, и 3D-превью. */
export function resolveCabinetSize(spec: CabinetSpec) {
  return {
    W: Math.max(250, spec.width),
    H: Math.max(250, spec.height),
    D: Math.max(220, spec.depth),
    // Фасады ящиков занимают всю высоту, поэтому двери вместе с ними невозможны.
    doors: spec.drawers > 0 || spec.type === 'drawer-unit' ? 0 : spec.doors,
  };
}

/** Размеры из дюймов дробные: убираем хвосты вроде 577.5999999. */
function roundPart(p: PartItem): PartItem {
  return { ...p, width: Math.round(p.width * 10) / 10, height: Math.round(p.height * 10) / 10 };
}

export function generateCabinetModule(
  spec: CabinetSpec,
  materials: MaterialSheet[]
): GeneratedModuleResult {
  const corpusMat = materials.find((m) => m.id === spec.corpusMaterialId) ?? materials[0];
  const facadeMat = materials.find((m) => m.id === spec.facadeMaterialId) ?? corpusMat;
  const backMat = materials.find((m) => m.id === spec.backMaterialId);

  const T = corpusMat?.thickness ?? 16;
  const { W, H, D, doors } = resolveCabinetSize(spec);
  const innerW = Math.max(100, W - 2 * T);
  const shelfW = Math.max(100, innerW - 2);
  const shelfD = Math.max(150, D - 25);
  const prefix = spec.label.trim() || 'Cabinet';
  const uid = () => `gen-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  const parts: PartItem[] = [];
  const hardware: HardwareItem[] = [];
  const warnings: CabinetWarning[] = [];

  if (spec.type === 'desk') {
    parts.push(
      {
        id: uid(),
        name: `${prefix} — Desktop`,
        materialId: facadeMat.id,
        width: W,
        height: D,
        qty: 1,
        allowRotate: !facadeMat.hasGrain,
        edges: { top: 'pvc20', bottom: 'pvc20', left: 'pvc20', right: 'pvc20' },
      },
      {
        id: uid(),
        name: `${prefix} — Side Leg Panel`,
        materialId: corpusMat.id,
        width: H - (facadeMat?.thickness ?? 16),
        height: D - 20,
        qty: 2,
        allowRotate: !corpusMat.hasGrain,
        edges: { top: 'pvc20', bottom: 'pvc20', left: 'pvc20', right: 'pvc20' },
      },
      {
        id: uid(),
        name: `${prefix} — Modesty Apron`,
        materialId: corpusMat.id,
        width: innerW,
        height: Math.min(350, Math.round(H * 0.45)),
        qty: 1,
        allowRotate: !corpusMat.hasGrain,
        edges: { top: 'pvc04', bottom: 'pvc04', left: 'none', right: 'none' },
      }
    );
    hardware.push(
      {
        id: uid(),
        name: `Leveling Glide Foot (${prefix})`,
        unit: 'pcs',
        qty: 4,
        unitPrice: 1.5,
        category: 'fasteners',
      },
      {
        id: uid(),
        name: `Cam Lock & Dowel Pack (${prefix})`,
        unit: 'set',
        qty: 1,
        unitPrice: 8.5,
        category: 'fasteners',
      }
    );
    return { parts: parts.map(roundPart), hardware, errors: [], warnings };
  }

  const slideLength = SLIDE_LENGTHS.find((l) => l <= D - SLIDE_DEPTH_RESERVE);
  const drawerFacadeH =
    spec.drawers > 0 ? Math.floor((H - 4 * (spec.drawers + 1)) / spec.drawers) : 0;

  if (spec.drawers > 0) {
    const errors: CabinetError[] = [];
    if (slideLength === undefined) errors.push('drawer-depth');
    if (drawerFacadeH < MIN_DRAWER_FRONT_H) errors.push('drawer-height');
    if (errors.length > 0) return { parts: [], hardware: [], errors, warnings };
  }

  parts.push({
    id: uid(),
    name: `${prefix} — Side Panel`,
    materialId: corpusMat.id,
    width: H,
    height: D,
    qty: 2,
    allowRotate: !corpusMat.hasGrain,
    // width = высота шкафа, поэтому передний торец это top
    edges: { top: 'pvc20', bottom: 'none', left: 'pvc04', right: 'pvc04' },
  });

  if (spec.type === 'base-cabinet') {
    parts.push(
      {
        id: uid(),
        name: `${prefix} — Bottom Deck`,
        materialId: corpusMat.id,
        width: innerW,
        height: D,
        qty: 1,
        allowRotate: !corpusMat.hasGrain,
        edges: { top: 'pvc20', bottom: 'none', left: 'none', right: 'none' },
      },
      {
        id: uid(),
        name: `${prefix} — Top Stretcher Rail`,
        materialId: corpusMat.id,
        width: innerW,
        height: 100,
        qty: 2,
        allowRotate: true,
        edges: { top: 'pvc04', bottom: 'pvc04', left: 'none', right: 'none' },
      }
    );
    hardware.push({
      id: uid(),
      name: `Adjustable Plinth Leg 100mm (${prefix})`,
      unit: 'pcs',
      qty: 4,
      unitPrice: 1.2,
      category: 'fasteners',
    });
  } else {
    parts.push({
      id: uid(),
      name: `${prefix} — Top / Bottom Panel`,
      materialId: corpusMat.id,
      width: innerW,
      height: D,
      qty: 2,
      allowRotate: !corpusMat.hasGrain,
      edges: { top: 'pvc20', bottom: 'none', left: 'none', right: 'none' },
    });
  }

  if (spec.type === 'wall-cabinet') {
    hardware.push({
      id: uid(),
      name: `Heavy-Duty Wall Hanging Bracket (${prefix})`,
      unit: 'set',
      qty: 1,
      unitPrice: 6.5,
      category: 'fasteners',
    });
  }

  if (spec.shelves > 0) {
    parts.push({
      id: uid(),
      name: `${prefix} — Adjustable Shelf`,
      materialId: corpusMat.id,
      width: shelfW,
      height: shelfD,
      qty: spec.shelves,
      allowRotate: !corpusMat.hasGrain,
      edges: { top: 'pvc20', bottom: 'pvc04', left: 'pvc04', right: 'pvc04' },
    });
  }

  if (spec.drawers > 0 && slideLength !== undefined) {
    const drawerBoxW = Math.max(120, innerW - 26 - 2 * T);
    const drawerSideH = Math.max(100, Math.min(200, Math.floor((H - 60) / spec.drawers) - 45));

    parts.push(
      {
        id: uid(),
        name: `${prefix} — Drawer Front`,
        materialId: facadeMat.id,
        width: W - 4,
        height: drawerFacadeH,
        qty: spec.drawers,
        allowRotate: !facadeMat.hasGrain,
        edges: { top: 'pvc20', bottom: 'pvc20', left: 'pvc20', right: 'pvc20' },
      },
      {
        id: uid(),
        name: `${prefix} — Drawer Side`,
        materialId: corpusMat.id,
        width: slideLength,
        height: drawerSideH,
        qty: spec.drawers * 2,
        allowRotate: true,
        edges: { top: 'pvc04', bottom: 'none', left: 'pvc04', right: 'pvc04' },
      },
      {
        id: uid(),
        name: `${prefix} — Drawer Front/Back Sub`,
        materialId: corpusMat.id,
        width: drawerBoxW,
        height: drawerSideH,
        qty: spec.drawers * 2,
        allowRotate: true,
        edges: { top: 'pvc04', bottom: 'none', left: 'none', right: 'none' },
      }
    );

    if (backMat) {
      parts.push({
        id: uid(),
        name: `${prefix} — Drawer Bottom`,
        materialId: backMat.id,
        width: drawerBoxW + 2 * DRAWER_BOTTOM_INSERT,
        height: slideLength - 2 * T + 2 * DRAWER_BOTTOM_INSERT,
        qty: spec.drawers,
        allowRotate: true,
        edges: { top: 'none', bottom: 'none', left: 'none', right: 'none' },
      });
    } else {
      warnings.push('no-drawer-bottom');
    }

    hardware.push({
      id: uid(),
      name: `Drawer Pull Handle (${prefix})`,
      unit: 'pcs',
      qty: spec.drawers,
      unitPrice: 6.0,
      category: 'handles',
    });
    hardware.push({
      id: uid(),
      name: `Soft-Close Undermount Slides ${slideLength}mm (${prefix})`,
      unit: 'pair',
      qty: spec.drawers,
      unitPrice: 28,
      category: 'slides',
    });
  }

  if (doors > 0) {
    const doorW = Math.max(150, Math.floor((W - 4 * doors) / doors));
    const doorH = H - 4;
    parts.push({
      id: uid(),
      name: `${prefix} — Swing Door Front`,
      materialId: facadeMat.id,
      width: doorH,
      height: doorW,
      qty: doors,
      allowRotate: !facadeMat.hasGrain,
      edges: { top: 'pvc20', bottom: 'pvc20', left: 'pvc20', right: 'pvc20' },
    });

    const hingesPerDoor = doorH > 1600 ? 4 : doorH > 950 ? 3 : 2;
    hardware.push(
      {
        id: uid(),
        name: `Soft-Close Concealed Hinge (${prefix})`,
        unit: 'pcs',
        qty: doors * hingesPerDoor,
        unitPrice: 5.5,
        category: 'hinges',
      },
      {
        id: uid(),
        name: `Cabinet Pull Handle (${prefix})`,
        unit: 'pcs',
        qty: doors,
        unitPrice: 6.0,
        category: 'handles',
      }
    );
  }

  if (backMat) {
    parts.push({
      id: uid(),
      name: `${prefix} — HDF Back Panel`,
      materialId: backMat.id,
      width: H - 6,
      height: W - 6,
      qty: 1,
      allowRotate: true,
      edges: { top: 'none', bottom: 'none', left: 'none', right: 'none' },
    });
  }

  if (spec.type === 'wardrobe') {
    hardware.push({
      id: uid(),
      name: `Oval Chrome Closet Rod + Flanges (${prefix})`,
      unit: 'set',
      qty: 1,
      unitPrice: 16,
      category: 'other',
    });
  }

  return { parts: parts.map(roundPart), hardware, errors: [], warnings };
}
