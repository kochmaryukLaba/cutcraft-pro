import { CurrencyCode, EconomicsResult, PackingSummary, ProjectData } from '../types';

const CURRENCY_CONFIG: Record<CurrencyCode, { symbol: string; rate: number; locale: string }> = {
  USD: { symbol: '$', rate: 1, locale: 'en-US' },
  EUR: { symbol: '€', rate: 0.92, locale: 'de-DE' },
  GBP: { symbol: '£', rate: 0.79, locale: 'en-GB' },
};

export function formatMoney(amountUsd: number, currency: CurrencyCode): string {
  const cfg = CURRENCY_CONFIG[currency];
  const converted = amountUsd * cfg.rate;
  const formatted = new Intl.NumberFormat(cfg.locale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: Math.abs(converted) < 100 ? 2 : 0,
  }).format(converted);

  return currency === 'EUR' ? `${formatted} ${cfg.symbol}` : `${cfg.symbol}${formatted}`;
}

export function formatNum(val: number, digits = 1): string {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  }).format(val);
}

export function exportProjectCsv(
  project: ProjectData,
  packing: PackingSummary,
  econ: EconomicsResult,
  currency: CurrencyCode
): void {
  const matMap = new Map(project.materials.map((m) => [m.id, m.name]));
  const rows: string[][] = [
    ['CUTTING LIST & BOM', project.name],
    ['Part Name', 'Material', 'Length (mm)', 'Width (mm)', 'Qty', 'Rotate', 'Edge T', 'Edge B', 'Edge L', 'Edge R'],
  ];

  for (const p of project.parts) {
    rows.push([
      p.name,
      matMap.get(p.materialId) ?? p.materialId,
      String(p.width),
      String(p.height),
      String(p.qty),
      p.allowRotate ? 'Yes' : 'No',
      p.edges.top,
      p.edges.bottom,
      p.edges.left,
      p.edges.right,
    ]);
  }

  rows.push([]);
  rows.push(['HARDWARE', 'Category', 'Qty', 'Unit', 'Unit Price', 'Total']);
  for (const h of project.hardware) {
    rows.push([
      h.name,
      h.category,
      String(h.qty),
      h.unit,
      formatMoney(h.unitPrice, currency),
      formatMoney(h.qty * h.unitPrice, currency),
    ]);
  }

  rows.push([]);
  rows.push(['PRODUCTION & ECONOMICS SUMMARY']);
  rows.push(['Total Sheets', String(packing.totalSheets)]);
  rows.push(['Average Yield (%)', formatNum(packing.avgUtilizationPercent, 1)]);
  rows.push(['Total Cut Length (m)', formatNum(packing.totalCutLengthM, 1)]);
  rows.push(['Total Edge Banding (m)', formatNum(econ.edges.totalMeters, 1)]);
  rows.push(['Total Cost', formatMoney(econ.baseCost, currency)]);
  rows.push(['Client Price', formatMoney(econ.clientPrice, currency)]);
  rows.push(['Net Profit', formatMoney(econ.netProfit, currency)]);
  rows.push(['Net Margin (%)', formatNum(econ.marginPercent, 1)]);

  const csvContent =
    '\uFEFF' +
    rows
      .map((r) => r.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `cutcraft-${project.proposal.orderNumber || 'order'}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportProjectJson(project: ProjectData): void {
  const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `cutcraft-${project.proposal.orderNumber || 'project'}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
