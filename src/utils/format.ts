import { CurrencyCode, LanguageCode } from '../types';
import { getLocalIsoDate } from './normalizeProject';
import { safeJsonParse, sanitizeFilename } from './security';

export interface ExchangeRates {
  EUR: number;
  GBP: number;
  updatedAt: string;
}

export const DEFAULT_EXCHANGE_RATES: ExchangeRates = {
  EUR: 0.92,
  GBP: 0.79,
  updatedAt: getLocalIsoDate(),
};

const FX_STORAGE_KEY = 'cutcraft_pro_fx_rates_v1';

export function loadExchangeRates(): ExchangeRates {
  try {
    const raw = localStorage.getItem(FX_STORAGE_KEY);
    if (raw) {
      const parsed = safeJsonParse(raw) as Record<string, unknown>;
      const eur = Number(parsed?.EUR);
      const gbp = Number(parsed?.GBP);
      if (Number.isFinite(eur) && eur > 0 && Number.isFinite(gbp) && gbp > 0) {
        return {
          EUR: eur,
          GBP: gbp,
          updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : getLocalIsoDate(),
        };
      }
    }
  } catch {
    // fallback
  }
  return { ...DEFAULT_EXCHANGE_RATES };
}

export function saveExchangeRates(rates: ExchangeRates): void {
  try {
    localStorage.setItem(FX_STORAGE_KEY, JSON.stringify(rates));
  } catch {
    // ignore
  }
}

export const LANG_LOCALE: Record<LanguageCode, string> = {
  en: 'en-US',
  de: 'de-DE',
  es: 'es-ES',
  fr: 'fr-FR',
};

export function getCurrencyRate(currency: CurrencyCode, rates?: ExchangeRates): number {
  if (currency === 'USD') return 1;
  const r = rates ?? DEFAULT_EXCHANGE_RATES;
  return currency === 'EUR' ? r.EUR : r.GBP;
}

export function getCurrencySymbol(currency: CurrencyCode): string {
  return currency === 'USD' ? '$' : currency === 'EUR' ? '€' : '£';
}

export interface FormatMoneyOptions {
  exactDecimals?: boolean;
  rates?: ExchangeRates;
  lang?: LanguageCode;
}

export function formatMoney(
  amountUsd: number,
  currency: CurrencyCode,
  opts?: FormatMoneyOptions
): string {
  const rate = getCurrencyRate(currency, opts?.rates);
  const symbol = getCurrencySymbol(currency);
  const locale = opts?.lang ? LANG_LOCALE[opts.lang] : currency === 'EUR' ? 'de-DE' : currency === 'GBP' ? 'en-GB' : 'en-US';
  const converted = amountUsd * rate;
  const safeVal = Object.is(converted, -0) ? 0 : converted;
  const isNeg = safeVal < -0.0001;
  const absVal = Math.abs(safeVal);

  const exact = opts?.exactDecimals ?? false;
  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: exact ? 2 : 0,
    maximumFractionDigits: exact ? 2 : absVal < 100 ? 2 : 0,
  }).format(absVal);

  const sign = isNeg ? '-' : '';
  return currency === 'EUR' ? `${sign}${formatted} ${symbol}` : `${sign}${symbol}${formatted}`;
}

/** Форматирует уже сконвертированную сумму в целевой валюте (ровно 2 знака). */
export function formatDisplayCurrency(
  amountInCurrency: number,
  currency: CurrencyCode,
  lang: LanguageCode = 'en'
): string {
  const symbol = getCurrencySymbol(currency);
  const safeVal = Object.is(amountInCurrency, -0) ? 0 : amountInCurrency;
  const isNeg = safeVal < -0.0001;
  const absVal = Math.abs(safeVal);
  const formatted = new Intl.NumberFormat(LANG_LOCALE[lang], {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(absVal);
  const sign = isNeg ? '-' : '';
  return currency === 'EUR' ? `${sign}${formatted} ${symbol}` : `${sign}${symbol}${formatted}`;
}

export function formatNum(val: number, digits = 1, lang: LanguageCode = 'en'): string {
  return new Intl.NumberFormat(LANG_LOCALE[lang], {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  }).format(val);
}

export function exportProjectJson(project: { proposal: { orderNumber?: string } }): void {
  const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `cutcraft-${sanitizeFilename(project.proposal.orderNumber, 'project')}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
