import { CurrencyCode, EconomicsResult, ProjectData } from '../types';
import { ExchangeRates, getCurrencyRate } from './format';

export interface QuoteLineItem {
  id: 'materials' | 'hardware' | 'production' | 'delivery';
  amountDisplay: number; // в целевой валюте, округлённо до 2 знаков
}

export interface QuoteTotals {
  lines: QuoteLineItem[];
  subtotalExTaxDisplay: number;
  taxDisplay: number;
  totalDisplay: number;
  prepaymentDisplay: number;
  balanceDisplay: number;
  discountDisplay: number;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Считает строки КП в целевой валюте так, чтобы:
 * 1) сумма строк === subtotalExTaxDisplay (до цента), налог идёт отдельной строкой,
 * 2) subtotalExTaxDisplay + taxDisplay === totalDisplay (до цента),
 * 3) нулевые доставка и фурнитура не включаются.
 */
export function buildQuoteTotals(
  project: ProjectData,
  economics: EconomicsResult,
  currency: CurrencyCode,
  rates?: ExchangeRates
): QuoteTotals {
  const fx = getCurrencyRate(currency, rates);
  const totalDisplay = round2(economics.clientPrice * fx);
  const taxDisplay = round2(economics.taxAmount * fx);
  const subtotalExTaxDisplay = round2(totalDisplay - taxDisplay);
  const discountDisplay = round2(economics.discountAmount * fx);

  const prepPct = Math.min(100, Math.max(0, project.proposal.prepaymentPercent));
  const prepaymentDisplay = round2((totalDisplay * prepPct) / 100);
  const balanceDisplay = round2(totalDisplay - prepaymentDisplay);

  const rawItems: Array<{ id: QuoteLineItem['id']; rawUsd: number }> = [];
  const ratio = economics.baseCost > 0 ? economics.clientPrice / economics.baseCost : 1;

  const matUsd =
    (economics.sheetsNetCost + economics.edges.totalEdgeMaterialCost + economics.overheadCost * 0.5) *
    ratio;
  const hwUsd = economics.hardwareCost * ratio;
  const prodUsd =
    (economics.productionTotalCost - economics.deliveryAndInstallCost + economics.overheadCost * 0.5) *
    ratio;
  const delivUsd = economics.deliveryAndInstallCost * ratio;

  rawItems.push({ id: 'materials', rawUsd: matUsd });
  if (project.hardware.length > 0 && economics.hardwareCost > 0) {
    rawItems.push({ id: 'hardware', rawUsd: hwUsd });
  }
  rawItems.push({ id: 'production', rawUsd: prodUsd });
  if (economics.deliveryAndInstallCost > 0) {
    rawItems.push({ id: 'delivery', rawUsd: delivUsd });
  }

  const rawSum = rawItems.reduce((s, it) => s + it.rawUsd, 0);
  const scale = rawSum > 0 ? subtotalExTaxDisplay / rawSum : 0;

  const lines: QuoteLineItem[] = rawItems.map((it) => ({
    id: it.id,
    amountDisplay: round2(it.rawUsd * scale),
  }));

  // Компенсация копеечной погрешности округления на последней строке
  if (lines.length > 0) {
    const sumLines = round2(lines.reduce((s, l) => s + l.amountDisplay, 0));
    const diff = round2(subtotalExTaxDisplay - sumLines);
    if (diff !== 0) {
      lines[lines.length - 1].amountDisplay = round2(
        lines[lines.length - 1].amountDisplay + diff
      );
    }
  }

  return {
    lines,
    subtotalExTaxDisplay,
    taxDisplay,
    totalDisplay,
    prepaymentDisplay,
    balanceDisplay,
    discountDisplay,
  };
}
