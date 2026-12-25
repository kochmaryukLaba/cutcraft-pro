export type CurrencyCode = 'USD' | 'EUR' | 'GBP';
export type LanguageCode = 'en' | 'de' | 'es' | 'fr';
export type OrderStatus = 'draft' | 'quoted' | 'production' | 'completed';

export type EdgeType = 'none' | 'pvc04' | 'pvc20';

export interface PartEdges {
  top: EdgeType;
  bottom: EdgeType;
  left: EdgeType;
  right: EdgeType;
}

export interface MaterialSheet {
  id: string;
  name: string;
  code: string;
  thickness: number; // mm
  width: number; // mm (X)
  height: number; // mm (Y)
  pricePerSheet: number; // base currency USD
  hasGrain: boolean;
  color: string;
  edgeColor: string;
}

export interface PartItem {
  id: string;
  name: string;
  materialId: string;
  width: number; // mm
  height: number; // mm
  qty: number;
  allowRotate: boolean;
  edges: PartEdges;
}

export type HardwareCategory = 'hinges' | 'slides' | 'fasteners' | 'handles' | 'other';

export interface HardwareItem {
  id: string;
  name: string;
  unit: string;
  qty: number;
  unitPrice: number; // base currency USD
  category: HardwareCategory;
}

export type PackingStrategy = 'auto' | 'maxrects-bssf' | 'maxrects-baf' | 'guillotine';

/** saw: форматная пила, только сквозные резы; nesting: фрезерный станок с ЧПУ. */
export type CuttingMachine = 'saw' | 'nesting';

/** cut: размеры в таблице уже пильные; finished: размеры готовой детали (вычесть толщину кромки). */
export type EdgeThicknessMode = 'cut' | 'finished';

export interface CuttingSettings {
  machine: CuttingMachine;
  kerf: number;
  trim: number;
  strategy: PackingStrategy;
  respectGrain: boolean;
  minRemnantW: number;
  minRemnantH: number;
  edgeThicknessMode?: EdgeThicknessMode;
  useStockRemnants?: boolean;
}

export type TaxMode = 'none' | 'sales8' | 'vat19' | 'vat20' | 'vat21';

export interface EconomicsSettings {
  edge04PricePerM: number; // USD
  edge20PricePerM: number; // USD
  edgeWasteMm: number;
  cutPricePerM: number; // USD
  edgeWorkPricePerM: number; // USD
  drillingPricePerPart: number; // USD
  assemblyPricePerPart: number; // USD
  deliveryAndInstall: number; // USD
  overheadPercent: number;
  markupPercent: number;
  discountPercent: number;
  taxMode: TaxMode;
  creditRemnants: boolean;
  remnantValueFactor: number;
}

export interface ProposalMeta {
  companyName: string;
  companySubtitle: string;
  companyPhone: string;
  companyEmail: string;
  managerName: string;
  clientName: string;
  clientPhone: string;
  projectTitle: string;
  orderNumber: string;
  productionDays: number;
  warrantyMonths: number;
  prepaymentPercent: number;
  accentColor: string;
  notes: string;
}

export interface ProjectData {
  id: string;
  name: string;
  description: string;
  status: OrderStatus;
  updatedAt: string;
  materials: MaterialSheet[];
  parts: PartItem[];
  hardware: HardwareItem[];
  cutting: CuttingSettings;
  economics: EconomicsSettings;
  proposal: ProposalMeta;
  /** Складские остатки, уже списанные под этот заказ. */
  reservedStock?: StockRemnant[];
}

export interface StockRemnant {
  id: string;
  materialCode: string;
  materialName: string;
  thickness: number;
  width: number;
  height: number;
  areaM2: number;
  estimatedValueUsd: number;
  sourceOrder: string;
  sourceProjectId?: string;
  addedAt: string;
}

// --- 2D Nesting Results ---

export interface PlacedPart {
  uid: string;
  partId: string;
  code: string;
  labelIndex: number;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  origWidth: number;
  origHeight: number;
  finishedWidth: number;
  finishedHeight: number;
  rotated: boolean;
  edges: PartEdges; // как деталь лежит на листе (с учётом поворота)
  origEdges: PartEdges; // относительно origWidth × origHeight
  colorIndex: number;
}

export interface RemnantRect {
  x: number;
  y: number;
  width: number;
  height: number;
  areaM2: number;
}

export interface CutLine {
  order: number;
  orientation: 'V' | 'H';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface SheetLayout {
  sheetIndex: number;
  materialId: string;
  width: number;
  height: number;
  trim: number;
  isFromStock?: boolean;
  stockRemnantId?: string;
  stockValueUsd?: number;
  parts: PlacedPart[];
  remnants: RemnantRect[];
  cutLines?: CutLine[];
  usedAreaM2: number;
  remnantAreaM2: number;
  wasteAreaM2: number;
  utilizationPercent: number;
  cutLengthM: number;
}

export interface StrategyBenchmark {
  name: string;
  sheetsCount: number;
  utilizationPercent: number;
  isSelected: boolean;
  isNaive?: boolean;
}

export interface MaterialPackingResult {
  material: MaterialSheet;
  strategyUsed: string;
  benchmarks: StrategyBenchmark[];
  sheets: SheetLayout[];
  totalPartsPlaced: number;
  unplacedParts: PartItem[];
  totalSheetAreaM2: number;
  totalUsedAreaM2: number;
  totalRemnantAreaM2: number;
  totalWasteAreaM2: number;
  utilizationPercent: number;
  totalCutLengthM: number;
  naiveSheetsCount: number;
  savedSheetsCount: number;
  savedMoney: number;
}

export interface UnplacedPart {
  part: PartItem;
  reason: 'oversize' | 'no-material';
}

export interface PackingSummary {
  byMaterial: MaterialPackingResult[];
  totalSheets: number;
  stockSheetsUsed: number;
  usedStockIds: string[];
  totalPartsPlaced: number;
  totalUnplaced: number; // штук, не строк
  unplaced: UnplacedPart[];
  avgUtilizationPercent: number;
  totalCutLengthM: number;
  totalSavedSheets: number;
  totalSavedMoney: number;
}

// --- Economics Results ---

export interface EdgeSummary {
  pvc04Meters: number;
  pvc20Meters: number;
  totalMeters: number;
  pvc04Cost: number;
  pvc20Cost: number;
  totalEdgeMaterialCost: number;
}

export interface SensitivityPoint {
  discountPercent: number;
  clientPrice: number;
  netProfit: number;
  marginPercent: number;
}

export interface ProductionStage {
  id: 'cut' | 'edge' | 'drill' | 'assembly' | 'install';
  hours: number;
  cost: number;
  color: string;
  metricLabel: string;
}

export interface ScenarioComparison {
  id: 'aggressive' | 'current' | 'premium';
  markupPercent: number;
  discountPercent: number;
  clientPrice: number;
  netProfit: number;
  marginPercent: number;
  isCurrent?: boolean;
}

export interface EconomicsResult {
  sheetsGrossCost: number;
  remnantsCreditValue: number;
  sheetsNetCost: number;
  edges: EdgeSummary;
  hardwareCost: number;
  materialsTotalCost: number;

  cutWorkCost: number;
  edgeWorkCost: number;
  drillingWorkCost: number;
  assemblyWorkCost: number;
  deliveryAndInstallCost: number;
  productionTotalCost: number;

  overheadCost: number;
  baseCost: number;

  priceBeforeDiscount: number;
  discountAmount: number;
  clientPrice: number;
  taxAmount: number;
  netProfit: number;

  marginPercent: number;
  roiPercent: number;
  breakEvenPrice: number;
  maxSafeDiscountPercent: number;

  estimatedHours: number;
  profitPerHour: number;
  profitPerSheet: number;

  stages: ProductionStage[];
  scenarios: ScenarioComparison[];
  sensitivity: SensitivityPoint[];
}
