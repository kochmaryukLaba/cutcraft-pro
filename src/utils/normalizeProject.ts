import { DEFAULT_CUTTING, DEFAULT_ECONOMICS, PRESET_PROJECTS } from '../data/presets';
import { sanitizeHexColor } from './security';
import {
  CuttingMachine,
  CuttingSettings,
  EconomicsSettings,
  EdgeType,
  HardwareCategory,
  HardwareItem,
  MaterialSheet,
  OrderStatus,
  PackingStrategy,
  PartEdges,
  PartItem,
  ProjectData,
  ProposalMeta,
  StockRemnant,
  TaxMode,
} from '../types';

const VALID_STATUSES: ReadonlySet<OrderStatus> = new Set([
  'draft',
  'quoted',
  'production',
  'completed',
]);
const VALID_EDGES: ReadonlySet<EdgeType> = new Set(['none', 'pvc04', 'pvc20']);
const VALID_HW_CATS: ReadonlySet<HardwareCategory> = new Set([
  'hinges',
  'slides',
  'fasteners',
  'handles',
  'other',
]);
const VALID_STRATEGIES: ReadonlySet<PackingStrategy> = new Set([
  'auto',
  'maxrects-bssf',
  'maxrects-baf',
  'guillotine',
]);
const VALID_MACHINES: ReadonlySet<CuttingMachine> = new Set(['saw', 'nesting']);
const VALID_TAX_MODES: ReadonlySet<TaxMode> = new Set([
  'none',
  'sales8',
  'vat19',
  'vat20',
  'vat21',
]);

export function getLocalIsoDate(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function safeStr(v: unknown, fallback: string): string {
  return typeof v === 'string' ? v : fallback;
}

function safeColor(v: unknown, fallback: string): string {
  return sanitizeHexColor(v, fallback);
}

function safeNum(
  v: unknown,
  fallback: number,
  opts?: { min?: number; max?: number; integer?: boolean }
): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  if (!Number.isFinite(n)) return fallback;
  let val = opts?.integer ? Math.round(n) : n;
  if (opts?.min !== undefined) val = Math.max(opts.min, val);
  if (opts?.max !== undefined) val = Math.min(opts.max, val);
  return val;
}

function safeEdge(v: unknown): EdgeType {
  return typeof v === 'string' && VALID_EDGES.has(v as EdgeType) ? (v as EdgeType) : 'none';
}

function normalizeEdges(v: unknown): PartEdges {
  if (!isRecord(v)) return { top: 'none', bottom: 'none', left: 'none', right: 'none' };
  return {
    top: safeEdge(v.top),
    bottom: safeEdge(v.bottom),
    left: safeEdge(v.left),
    right: safeEdge(v.right),
  };
}

function normalizeMaterial(raw: unknown, idx: number): MaterialSheet | null {
  if (!isRecord(raw)) return null;
  const id = safeStr(raw.id, '').trim() || `mat-${idx + 1}`;
  return {
    id,
    name: safeStr(raw.name, `Material #${idx + 1}`),
    code: safeStr(raw.code, `MAT-${idx + 1}`),
    thickness: safeNum(raw.thickness, 16, { min: 1, max: 100 }),
    width: safeNum(raw.width, 2800, { min: 50, max: 10000 }),
    height: safeNum(raw.height, 2070, { min: 50, max: 10000 }),
    pricePerSheet: safeNum(raw.pricePerSheet, 0, { min: 0, max: 1_000_000 }),
    hasGrain: typeof raw.hasGrain === 'boolean' ? raw.hasGrain : false,
    color: safeColor(raw.color, '#cbd5e1'),
    edgeColor: safeColor(raw.edgeColor, '#64748b'),
  };
}

function normalizePart(raw: unknown, idx: number, fallbackMatId: string): PartItem | null {
  if (!isRecord(raw)) return null;
  // Неизвестный размер нельзя подменять своим: по нему распилят лист.
  if (safeNum(raw.width, 0) <= 0 || safeNum(raw.height, 0) <= 0) return null;
  const id = safeStr(raw.id, '').trim() || `p-${idx + 1}`;
  return {
    id,
    name: safeStr(raw.name, `Part #${idx + 1}`),
    materialId: safeStr(raw.materialId, fallbackMatId),
    width: safeNum(raw.width, 400, { min: 10, max: 10000 }),
    height: safeNum(raw.height, 300, { min: 10, max: 10000 }),
    qty: safeNum(raw.qty, 1, { min: 1, integer: true }),
    allowRotate: typeof raw.allowRotate === 'boolean' ? raw.allowRotate : true,
    edges: normalizeEdges(raw.edges),
  };
}

function normalizeHardware(raw: unknown, idx: number): HardwareItem | null {
  if (!isRecord(raw)) return null;
  const id = safeStr(raw.id, '').trim() || `h-${idx + 1}`;
  const cat =
    typeof raw.category === 'string' && VALID_HW_CATS.has(raw.category as HardwareCategory)
      ? (raw.category as HardwareCategory)
      : 'other';
  return {
    id,
    name: safeStr(raw.name, `Hardware #${idx + 1}`),
    unit: safeStr(raw.unit, 'pcs'),
    qty: safeNum(raw.qty, 1, { min: 0, max: 100000 }),
    unitPrice: safeNum(raw.unitPrice, 0, { min: 0, max: 1_000_000 }),
    category: cat,
  };
}

function normalizeCutting(raw: unknown): CuttingSettings {
  if (!isRecord(raw)) return { ...DEFAULT_CUTTING };
  return {
    machine:
      typeof raw.machine === 'string' && VALID_MACHINES.has(raw.machine as CuttingMachine)
        ? (raw.machine as CuttingMachine)
        : DEFAULT_CUTTING.machine,
    kerf: safeNum(raw.kerf, DEFAULT_CUTTING.kerf, { min: 0, max: 25 }),
    trim: safeNum(raw.trim, DEFAULT_CUTTING.trim, { min: 0, max: 500 }),
    strategy:
      typeof raw.strategy === 'string' && VALID_STRATEGIES.has(raw.strategy as PackingStrategy)
        ? (raw.strategy as PackingStrategy)
        : DEFAULT_CUTTING.strategy,
    respectGrain:
      typeof raw.respectGrain === 'boolean' ? raw.respectGrain : DEFAULT_CUTTING.respectGrain,
    minRemnantW: safeNum(raw.minRemnantW, DEFAULT_CUTTING.minRemnantW, { min: 50, max: 5000 }),
    minRemnantH: safeNum(raw.minRemnantH, DEFAULT_CUTTING.minRemnantH, { min: 50, max: 5000 }),
    edgeThicknessMode: raw.edgeThicknessMode === 'finished' ? 'finished' : 'cut',
    useStockRemnants: typeof raw.useStockRemnants === 'boolean' ? raw.useStockRemnants : false,
  };
}

function normalizeEconomics(raw: unknown): EconomicsSettings {
  if (!isRecord(raw)) return { ...DEFAULT_ECONOMICS };
  return {
    edge04PricePerM: safeNum(raw.edge04PricePerM, DEFAULT_ECONOMICS.edge04PricePerM, { min: 0 }),
    edge20PricePerM: safeNum(raw.edge20PricePerM, DEFAULT_ECONOMICS.edge20PricePerM, { min: 0 }),
    edgeWasteMm: safeNum(raw.edgeWasteMm, DEFAULT_ECONOMICS.edgeWasteMm, { min: 0, max: 500 }),
    cutPricePerM: safeNum(raw.cutPricePerM, DEFAULT_ECONOMICS.cutPricePerM, { min: 0 }),
    edgeWorkPricePerM: safeNum(raw.edgeWorkPricePerM, DEFAULT_ECONOMICS.edgeWorkPricePerM, { min: 0 }),
    drillingPricePerPart: safeNum(raw.drillingPricePerPart, DEFAULT_ECONOMICS.drillingPricePerPart, { min: 0 }),
    assemblyPricePerPart: safeNum(raw.assemblyPricePerPart, DEFAULT_ECONOMICS.assemblyPricePerPart, { min: 0 }),
    deliveryAndInstall: safeNum(raw.deliveryAndInstall, DEFAULT_ECONOMICS.deliveryAndInstall, { min: 0 }),
    overheadPercent: safeNum(raw.overheadPercent, DEFAULT_ECONOMICS.overheadPercent, { min: 0, max: 200 }),
    markupPercent: safeNum(raw.markupPercent, DEFAULT_ECONOMICS.markupPercent, { min: 0, max: 500 }),
    discountPercent: safeNum(raw.discountPercent, DEFAULT_ECONOMICS.discountPercent, { min: 0, max: 100 }),
    taxMode:
      typeof raw.taxMode === 'string' && VALID_TAX_MODES.has(raw.taxMode as TaxMode)
        ? (raw.taxMode as TaxMode)
        : DEFAULT_ECONOMICS.taxMode,
    creditRemnants:
      typeof raw.creditRemnants === 'boolean' ? raw.creditRemnants : DEFAULT_ECONOMICS.creditRemnants,
    remnantValueFactor: safeNum(raw.remnantValueFactor, DEFAULT_ECONOMICS.remnantValueFactor, {
      min: 0,
      max: 1,
    }),
  };
}

function normalizeProposal(raw: unknown, fallbackCompany?: Partial<ProposalMeta>): ProposalMeta {
  const baseCompany = fallbackCompany ?? PRESET_PROJECTS[0].proposal;
  const src = isRecord(raw) ? raw : {};
  return {
    companyName: safeStr(src.companyName, baseCompany.companyName ?? 'My Workshop'),
    companySubtitle: safeStr(src.companySubtitle, baseCompany.companySubtitle ?? ''),
    companyPhone: safeStr(src.companyPhone, baseCompany.companyPhone ?? ''),
    companyEmail: safeStr(src.companyEmail, baseCompany.companyEmail ?? ''),
    managerName: safeStr(src.managerName, baseCompany.managerName ?? ''),
    clientName: safeStr(src.clientName, ''),
    clientPhone: safeStr(src.clientPhone, ''),
    projectTitle: safeStr(src.projectTitle, ''),
    orderNumber: safeStr(src.orderNumber, ''),
    productionDays: safeNum(src.productionDays, 14, { min: 0, max: 365, integer: true }),
    warrantyMonths: safeNum(src.warrantyMonths, 24, { min: 0, max: 120, integer: true }),
    prepaymentPercent: safeNum(src.prepaymentPercent, 50, { min: 0, max: 100, integer: true }),
    accentColor: safeColor(src.accentColor, baseCompany.accentColor ?? '#d97706'),
    notes: safeStr(src.notes, ''),
  };
}

/** Одинаковые id из чужого файла привели бы к тому, что правка одной строки меняла бы обе. */
function withUniqueIds<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.map((item) => {
    let id = item.id;
    for (let n = 2; seen.has(id); n++) id = `${item.id}-${n}`;
    seen.add(id);
    return id === item.id ? item : { ...item, id };
  });
}

export function normalizeProject(
  input: unknown,
  fallbackCompany?: Partial<ProposalMeta>
): ProjectData | null {
  if (!isRecord(input)) return null;
  if (!Array.isArray(input.materials) || !Array.isArray(input.parts)) return null;

  const materials = input.materials
    .map((m, idx) => normalizeMaterial(m, idx))
    .filter((m): m is MaterialSheet => m !== null);

  if (materials.length === 0) return null;

  const fallbackMatId = materials[0].id;
  const parts = input.parts
    .map((p, idx) => normalizePart(p, idx, fallbackMatId))
    .filter((p): p is PartItem => p !== null);
  if (parts.length < input.parts.length) return null;

  const hardware = Array.isArray(input.hardware)
    ? input.hardware
        .map((h, idx) => normalizeHardware(h, idx))
        .filter((h): h is HardwareItem => h !== null)
    : [];

  const reservedStock = Array.isArray(input.reservedStock)
    ? input.reservedStock
        .map((r, idx) => normalizeStockRemnant(r, idx))
        .filter((r): r is StockRemnant => r !== null)
    : [];

  const status: OrderStatus =
    typeof input.status === 'string' && VALID_STATUSES.has(input.status as OrderStatus)
      ? (input.status as OrderStatus)
      : 'draft';

  const id = safeStr(input.id, '').trim() || `proj-${Date.now()}`;
  const name = safeStr(input.name, '').trim() || 'Imported Order';
  const proposal = normalizeProposal(input.proposal, fallbackCompany);
  if (!proposal.projectTitle) proposal.projectTitle = name;

  return {
    id,
    name,
    description: safeStr(input.description, ''),
    status,
    updatedAt: safeStr(input.updatedAt, getLocalIsoDate()),
    materials: withUniqueIds(materials),
    parts: withUniqueIds(parts),
    hardware: withUniqueIds(hardware),
    cutting: normalizeCutting(input.cutting),
    economics: normalizeEconomics(input.economics),
    proposal,
    ...(reservedStock.length > 0 ? { reservedStock } : {}),
  };
}

export function normalizeStockRemnant(input: unknown, idx: number): StockRemnant | null {
  if (!isRecord(input)) return null;
  const width = safeNum(input.width, 0, { min: 0, max: 10000 });
  const height = safeNum(input.height, 0, { min: 0, max: 10000 });
  if (width <= 0 || height <= 0) return null;
  return {
    id: safeStr(input.id, '').trim() || `rem-${idx + 1}`,
    materialCode: safeStr(input.materialCode, 'MAT'),
    materialName: safeStr(input.materialName, 'Panel Offcut'),
    thickness: safeNum(input.thickness, 16, { min: 1, max: 100 }),
    width,
    height,
    areaM2: safeNum(input.areaM2, (width * height) / 1_000_000, { min: 0 }),
    estimatedValueUsd: safeNum(input.estimatedValueUsd, 0, { min: 0 }),
    sourceOrder: safeStr(input.sourceOrder, ''),
    sourceProjectId: typeof input.sourceProjectId === 'string' ? input.sourceProjectId : undefined,
    addedAt: safeStr(input.addedAt, getLocalIsoDate()),
  };
}

export function getNextOrderNumber(existing: ProjectData[], prefix = 'NC'): string {
  const year = new Date().getFullYear();
  const re = new RegExp(`^${prefix}-${year}-(\\d+)$`);
  let maxSeq = 0;
  for (const p of existing) {
    const m = p.proposal.orderNumber.match(re);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  return `${prefix}-${year}-${String(maxSeq + 1).padStart(4, '0')}`;
}

export function createNewProject(
  existing: ProjectData[],
  companySource?: Partial<ProposalMeta>
): ProjectData {
  const id = `proj-${Date.now()}`;
  const orderNumber = getNextOrderNumber(existing);
  const src = companySource ?? PRESET_PROJECTS[0].proposal;
  const baseMats = structuredClone(PRESET_PROJECTS[0].materials);
  return {
    id,
    name: `Custom Order ${orderNumber}`,
    description: '',
    status: 'draft',
    updatedAt: getLocalIsoDate(),
    materials: baseMats,
    parts: [
      {
        id: `p-${Date.now()}`,
        name: 'Cabinet Side Panel',
        materialId: baseMats[0].id,
        width: 720,
        height: 560,
        qty: 4,
        allowRotate: true,
        edges: { top: 'pvc20', bottom: 'none', left: 'pvc04', right: 'pvc04' },
      },
    ],
    hardware: [],
    cutting: { ...DEFAULT_CUTTING },
    economics: { ...DEFAULT_ECONOMICS },
    proposal: {
      companyName: src.companyName ?? 'NordCraft Millwork',
      companySubtitle: src.companySubtitle ?? '',
      companyPhone: src.companyPhone ?? '',
      companyEmail: src.companyEmail ?? '',
      managerName: src.managerName ?? '',
      clientName: '',
      clientPhone: '',
      projectTitle: `Custom Cabinetry (${orderNumber})`,
      orderNumber,
      productionDays: 14,
      warrantyMonths: 24,
      prepaymentPercent: 50,
      accentColor: src.accentColor ?? '#d97706',
      notes: '',
    },
  };
}

/**
 * Остатки, из которых можно кроить заказ: сначала уже списанные под него, потом склад.
 * Обрезки самого заказа не годятся: они появятся только после его распила.
 */
export function stockForProject(
  stock: StockRemnant[],
  projectId: string,
  orderNumber: string,
  reserved: StockRemnant[] = []
): StockRemnant[] {
  const foreign = stock.filter((item) =>
    item.sourceProjectId ? item.sourceProjectId !== projectId : item.sourceOrder !== orderNumber
  );
  return [...reserved, ...foreign];
}

export function addMissingStock(stock: StockRemnant[], items: StockRemnant[]): StockRemnant[] {
  const known = new Set(stock.map((r) => r.id));
  return [...items.filter((r) => !known.has(r.id)), ...stock];
}

export function mergeHarvestedRemnants(
  existing: StockRemnant[],
  incoming: StockRemnant[],
  projectId: string,
  orderNumber: string
): StockRemnant[] {
  const kept = existing.filter((item) => {
    if (item.sourceProjectId) return item.sourceProjectId !== projectId;
    return item.sourceOrder !== orderNumber;
  });
  return [...incoming, ...kept];
}
