import {
  EconomicsResult,
  EconomicsSettings,
  EdgeSummary,
  HardwareItem,
  PackingSummary,
  PartItem,
  ProductionStage,
  ScenarioComparison,
  SensitivityPoint,
  TaxMode,
} from '../types';

export function calculateEdges(parts: PartItem[], settings: EconomicsSettings): EdgeSummary {
  let pvc04Mm = 0;
  let pvc20Mm = 0;

  const addSide = (type: string, lengthMm: number, qty: number) => {
    if (type === 'none') return;
    const withWaste = (lengthMm + settings.edgeWasteMm) * qty;
    if (type === 'pvc04') pvc04Mm += withWaste;
    if (type === 'pvc20') pvc20Mm += withWaste;
  };

  for (const p of parts) {
    if (p.qty <= 0) continue;
    addSide(p.edges.top, p.width, p.qty);
    addSide(p.edges.bottom, p.width, p.qty);
    addSide(p.edges.left, p.height, p.qty);
    addSide(p.edges.right, p.height, p.qty);
  }

  const pvc04Meters = pvc04Mm / 1000;
  const pvc20Meters = pvc20Mm / 1000;
  const totalMeters = pvc04Meters + pvc20Meters;

  const pvc04Cost = pvc04Meters * settings.edge04PricePerM;
  const pvc20Cost = pvc20Meters * settings.edge20PricePerM;

  return {
    pvc04Meters,
    pvc20Meters,
    totalMeters,
    pvc04Cost,
    pvc20Cost,
    totalEdgeMaterialCost: pvc04Cost + pvc20Cost,
  };
}

function calcTax(clientPrice: number, taxMode: TaxMode): number {
  if (clientPrice <= 0) return 0;
  switch (taxMode) {
    case 'none':
      return 0;
    case 'sales8':
      return clientPrice * (0.0825 / 1.0825);
    case 'vat19':
      return clientPrice * (19 / 119);
    case 'vat20':
      return clientPrice * (20 / 120);
    case 'vat21':
      return clientPrice * (21 / 121);
  }
}

function calcBreakEvenPrice(baseCost: number, taxMode: TaxMode): number {
  switch (taxMode) {
    case 'none':
      return baseCost;
    case 'sales8':
      return baseCost * 1.0825;
    case 'vat19':
      return baseCost * 1.19;
    case 'vat20':
      return baseCost * 1.2;
    case 'vat21':
      return baseCost * 1.21;
  }
}

export function calculateEconomics(
  packing: PackingSummary,
  parts: PartItem[],
  hardware: HardwareItem[],
  settings: EconomicsSettings,
  baseScenario?: { markupPercent: number; discountPercent: number }
): EconomicsResult {
  let sheetsGrossCost = 0;
  let remnantsCreditValue = 0;

  for (const matRes of packing.byMaterial) {
    let matSheetCost = 0;
    for (const sh of matRes.sheets) {
      matSheetCost += sh.isFromStock ? (sh.stockValueUsd ?? 0) : matRes.material.pricePerSheet;
    }
    sheetsGrossCost += matSheetCost;

    const sheetAreaM2 = (matRes.material.width * matRes.material.height) / 1_000_000;
    const pricePerM2 = sheetAreaM2 > 0 ? matRes.material.pricePerSheet / sheetAreaM2 : 0;
    remnantsCreditValue += matRes.totalRemnantAreaM2 * pricePerM2 * settings.remnantValueFactor;
  }

  const sheetsNetCost = settings.creditRemnants
    ? Math.max(0, sheetsGrossCost - remnantsCreditValue)
    : sheetsGrossCost;

  const edges = calculateEdges(parts, settings);
  const hardwareCost = hardware.reduce((sum, h) => sum + h.qty * h.unitPrice, 0);
  const materialsTotalCost = sheetsNetCost + edges.totalEdgeMaterialCost + hardwareCost;

  const totalPartsCount = parts.reduce((sum, p) => sum + Math.max(0, p.qty), 0);
  const cutWorkCost = packing.totalCutLengthM * settings.cutPricePerM;
  const edgeWorkCost = edges.totalMeters * settings.edgeWorkPricePerM;
  const drillingWorkCost = totalPartsCount * settings.drillingPricePerPart;
  const assemblyWorkCost = totalPartsCount * settings.assemblyPricePerPart;
  const deliveryAndInstallCost = settings.deliveryAndInstall;

  const productionTotalCost =
    cutWorkCost + edgeWorkCost + drillingWorkCost + assemblyWorkCost + deliveryAndInstallCost;

  const directCost = materialsTotalCost + productionTotalCost;
  const overheadCost = directCost * (settings.overheadPercent / 100);
  const baseCost = directCost + overheadCost;

  const priceBeforeDiscount = baseCost * (1 + settings.markupPercent / 100);
  const discountAmount = priceBeforeDiscount * (settings.discountPercent / 100);
  const clientPrice = Math.max(0, priceBeforeDiscount - discountAmount);

  const taxAmount = calcTax(clientPrice, settings.taxMode);
  const netProfit = clientPrice - baseCost - taxAmount;

  const marginPercent = clientPrice > 0 ? (netProfit / clientPrice) * 100 : 0;
  const roiPercent = baseCost > 0 ? (netProfit / baseCost) * 100 : 0;

  const breakEvenPrice = calcBreakEvenPrice(baseCost, settings.taxMode);
  const maxSafeDiscountPercent =
    priceBeforeDiscount > 0
      ? Math.max(0, ((priceBeforeDiscount - breakEvenPrice) / priceBeforeDiscount) * 100)
      : 0;

  const cutHours = Math.max(0.5, packing.totalCutLengthM / 35 + packing.totalSheets * 0.15);
  const edgeHours = Math.max(0.5, edges.totalMeters / 25);
  const drillHours = Math.max(0.5, totalPartsCount / 14);
  const assemblyHours = Math.max(1, totalPartsCount / 9);
  const installHours = deliveryAndInstallCost > 0 ? Math.max(2, totalPartsCount / 18) : 0;

  const stages: ProductionStage[] = [
    {
      id: 'cut',
      hours: cutHours,
      cost: cutWorkCost,
      color: '#38bdf8',
      metricLabel: `${packing.totalCutLengthM.toFixed(1)} m / ${packing.totalSheets} sht`,
    },
    {
      id: 'edge',
      hours: edgeHours,
      cost: edgeWorkCost,
      color: '#818cf8',
      metricLabel: `${edges.totalMeters.toFixed(1)} m`,
    },
    {
      id: 'drill',
      hours: drillHours,
      cost: drillingWorkCost,
      color: '#a855f7',
      metricLabel: `${totalPartsCount} pcs`,
    },
    {
      id: 'assembly',
      hours: assemblyHours,
      cost: assemblyWorkCost,
      color: '#f59e0b',
      metricLabel: `${totalPartsCount} pcs + BOM`,
    },
    {
      id: 'install',
      hours: installHours,
      cost: deliveryAndInstallCost,
      color: '#10b981',
      metricLabel: deliveryAndInstallCost > 0 ? '2-person crew' : 'Will-call pickup',
    },
  ];

  const estimatedHours = stages.reduce((s, st) => s + st.hours, 0);
  const profitPerHour = estimatedHours > 0 ? netProfit / estimatedHours : 0;
  const profitPerSheet = packing.totalSheets > 0 ? netProfit / packing.totalSheets : 0;

  const buildScenario = (
    id: 'aggressive' | 'current' | 'premium',
    markup: number,
    discount: number,
    isCurrent = false
  ): ScenarioComparison => {
    const pBefore = baseCost * (1 + markup / 100);
    const pClient = Math.max(0, pBefore * (1 - discount / 100));
    const t = calcTax(pClient, settings.taxMode);
    const prof = pClient - baseCost - t;
    const m = pClient > 0 ? (prof / pClient) * 100 : 0;
    return {
      id,
      markupPercent: markup,
      discountPercent: discount,
      clientPrice: pClient,
      netProfit: prof,
      marginPercent: m,
      isCurrent,
    };
  };

  const baseM = baseScenario?.markupPercent ?? settings.markupPercent;
  const baseD = baseScenario?.discountPercent ?? settings.discountPercent;
  const aggDiscount = Math.min(25, baseD + 7);
  const premMarkup = baseM + 15;

  const scenarios: ScenarioComparison[] = [
    buildScenario(
      'aggressive',
      baseM,
      aggDiscount,
      settings.markupPercent === baseM && settings.discountPercent === aggDiscount && aggDiscount !== baseD
    ),
    buildScenario(
      'current',
      baseM,
      baseD,
      settings.markupPercent === baseM && settings.discountPercent === baseD
    ),
    buildScenario(
      'premium',
      premMarkup,
      0,
      settings.markupPercent === premMarkup && settings.discountPercent === 0
    ),
  ];

  const sensitivity: SensitivityPoint[] = [0, 3, 5, 8, 10, 12, 15, 20, 25].map((d) => {
    const p = priceBeforeDiscount * (1 - d / 100);
    const t = calcTax(p, settings.taxMode);
    const prof = p - baseCost - t;
    const m = p > 0 ? (prof / p) * 100 : 0;
    return {
      discountPercent: d,
      clientPrice: p,
      netProfit: prof,
      marginPercent: m,
    };
  });

  return {
    sheetsGrossCost,
    remnantsCreditValue,
    sheetsNetCost,
    edges,
    hardwareCost,
    materialsTotalCost,
    cutWorkCost,
    edgeWorkCost,
    drillingWorkCost,
    assemblyWorkCost,
    deliveryAndInstallCost,
    productionTotalCost,
    overheadCost,
    baseCost,
    priceBeforeDiscount,
    discountAmount,
    clientPrice,
    taxAmount,
    netProfit,
    marginPercent,
    roiPercent,
    breakEvenPrice,
    maxSafeDiscountPercent,
    estimatedHours,
    profitPerHour,
    profitPerSheet,
    stages,
    scenarios,
    sensitivity,
  };
}
