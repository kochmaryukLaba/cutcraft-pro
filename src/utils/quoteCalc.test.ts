import { describe, expect, it } from 'vitest';
import { PRESET_PROJECTS } from '../data/presets';
import { runPacking } from '../engine/packer';
import { calculateEconomics } from '../engine/economics';
import { buildQuoteTotals } from './quoteCalc';
import { formatMoney } from './format';
import { encodeCode128B } from './code128';
import { CurrencyCode } from '../types';

describe('Quote totals & rounding', () => {
  it('matches sum of quote lines to the subtotal before tax across all presets and currencies', () => {
    const currencies: CurrencyCode[] = ['USD', 'EUR', 'GBP'];
    for (const proj of PRESET_PROJECTS) {
      const pack = runPacking(proj.materials, proj.parts, proj.cutting);
      const econ = calculateEconomics(pack, proj.parts, proj.hardware, proj.economics);
      for (const cur of currencies) {
        const q = buildQuoteTotals(proj, econ, cur);
        const lineSum = Math.round(q.lines.reduce((s, l) => s + l.amountDisplay, 0) * 100) / 100;
        expect(lineSum).toBe(q.subtotalExTaxDisplay);
        expect(Math.round((q.subtotalExTaxDisplay + q.taxDisplay) * 100) / 100).toBe(q.totalDisplay);
        expect(Math.round((q.prepaymentDisplay + q.balanceDisplay) * 100) / 100).toBe(q.totalDisplay);
      }
    }
  });

  it('hides delivery and hardware lines when their amounts are 0', () => {
    const proj = {
      ...PRESET_PROJECTS[0],
      hardware: [],
      economics: { ...PRESET_PROJECTS[0].economics, deliveryAndInstall: 0 },
    };
    const pack = runPacking(proj.materials, proj.parts, proj.cutting);
    const econ = calculateEconomics(pack, proj.parts, proj.hardware, proj.economics);
    const q = buildQuoteTotals(proj, econ, 'USD');
    const ids = q.lines.map((l) => l.id);
    expect(ids).not.toContain('delivery');
    expect(ids).not.toContain('hardware');
    expect(ids).toEqual(['materials', 'production']);
  });

  it('formats negative money with minus before currency symbol', () => {
    expect(formatMoney(-120, 'USD')).toBe('-$120');
    expect(formatMoney(-120, 'USD', { exactDecimals: true })).toBe('-$120.00');
    expect(formatMoney(-100, 'GBP', { rates: { EUR: 0.9, GBP: 0.8, updatedAt: '2026-12-25' } })).toBe('-£80');
  });

  it('encodes Code 128B with valid module width', () => {
    const encoded = encodeCode128B('NC-2026-0418-A-01');
    expect(encoded.bars.length).toBeGreaterThan(20);
    // Start(11) + 17 chars(187) + Checksum(11) + Stop(13) + 2*10 quietZone
    expect(encoded.totalModules).toBe(11 + 17 * 11 + 11 + 13 + 20);
  });
});
