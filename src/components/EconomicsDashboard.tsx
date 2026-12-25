import React, { useState } from 'react';
import {
  TrendingUp,
  DollarSign,
  ShieldAlert,
  Clock,
  SlidersHorizontal,
  PieChart,
  Activity,
  Factory,
  Sparkles,
} from 'lucide-react';
import {
  CurrencyCode,
  EconomicsResult,
  EconomicsSettings,
  LanguageCode,
  PackingSummary,
  TaxMode,
} from '../types';
import { ExchangeRates, formatMoney, formatNum } from '../utils/format';
import { estimatePackingWeightKg, formatLengthM, formatWeight, UnitSystem } from '../utils/units';
import { getLocalIsoDate } from '../utils/normalizeProject';
import { TAX_LABELS, t } from '../utils/i18n';
import { UnplacedAlert } from './UnplacedAlert';
import { NumberInput } from './NumberInput';

interface EconomicsDashboardProps {
  settings: EconomicsSettings;
  economics: EconomicsResult;
  packing: PackingSummary;
  currency: CurrencyCode;
  unit?: UnitSystem;
  rates: ExchangeRates;
  lang: LanguageCode;
  baseScenario: { markupPercent: number; discountPercent: number };
  onSettingsChange: (next: EconomicsSettings, updateBase?: boolean) => void;
  onResetScenario: () => void;
  onRatesChange: (next: ExchangeRates) => void;
}

export const EconomicsDashboard: React.FC<EconomicsDashboardProps> = ({
  settings,
  economics,
  packing,
  currency,
  unit = 'mm',
  rates,
  lang,
  baseScenario,
  onSettingsChange,
  onResetScenario,
  onRatesChange,
}) => {
  const [hoveredSeg, setHoveredSeg] = useState<string | null>(null);
  const fmtMoney = (usd: number) => formatMoney(usd, currency, { rates, lang });

  const update = <K extends keyof EconomicsSettings>(key: K, value: EconomicsSettings[K]) => {
    const isManualPricing = key === 'markupPercent' || key === 'discountPercent';
    onSettingsChange({ ...settings, [key]: value }, isManualPricing);
  };

  const marginStatus =
    economics.marginPercent >= 25
      ? { label: t(lang, 'marginHigh'), cls: 'badge-emerald' }
      : economics.marginPercent >= 12
        ? { label: t(lang, 'marginNormal'), cls: 'badge-blue' }
        : economics.marginPercent > 0
          ? { label: t(lang, 'marginLow'), cls: 'badge-amber' }
          : { label: t(lang, 'marginLoss'), cls: 'badge-rose' };

  const segments = [
    {
      label: t(lang, 'sheetMaterials'),
      value: economics.sheetsNetCost + economics.edges.totalEdgeMaterialCost,
      color: '#38bdf8',
    },
    { label: t(lang, 'hardwareTitle').split(' ')[0], value: economics.hardwareCost, color: '#818cf8' },
    { label: t(lang, 'secProduction'), value: economics.productionTotalCost, color: '#a855f7' },
    { label: t(lang, 'overhead').replace(' (%)', ''), value: economics.overheadCost, color: '#f59e0b' },
    { label: t(lang, 'taxMode'), value: economics.taxAmount, color: '#f43f5e' },
    { label: t(lang, 'netProfit'), value: Math.max(0, economics.netProfit), color: '#10b981' },
  ];

  const totalChartVal = segments.reduce((s, seg) => s + seg.value, 0) || 1;
  const activeSeg = segments.find((s) => s.label === hoveredSeg);
  const radius = 70;
  const circumference = 2 * Math.PI * radius;
  let cumulativeFrac = 0;

  const chartW = 540;
  const chartH = 220;
  const padL = 70;
  const padR = 24;
  const padT = 20;
  const padB = 34;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;

  const profits = economics.sensitivity.map((s) => s.netProfit);
  const maxProf = Math.max(50, ...profits) * 1.12;
  const minProf = Math.min(0, ...profits) * 1.15;
  const profRange = maxProf - minProf || 1;

  const xForDiscount = (d: number) => padL + (d / 25) * plotW;
  const yForProfit = (p: number) => padT + ((maxProf - p) / profRange) * plotH;
  const zeroY = yForProfit(0);

  const linePath = economics.sensitivity
    .map(
      (pt, i) =>
        `${i === 0 ? 'M' : 'L'} ${xForDiscount(pt.discountPercent).toFixed(1)} ${yForProfit(pt.netProfit).toFixed(1)}`
    )
    .join(' ');

  const areaPath = `${linePath} L ${xForDiscount(25).toFixed(1)} ${zeroY.toFixed(1)} L ${xForDiscount(0).toFixed(1)} ${zeroY.toFixed(1)} Z`;

  const currentX = xForDiscount(Math.min(25, Math.max(0, settings.discountPercent)));
  const currentY = yForProfit(economics.netProfit);

  const stageName = (id: string) => {
    switch (id) {
      case 'cut':
        return t(lang, 'stCut');
      case 'edge':
        return t(lang, 'stEdge');
      case 'drill':
        return t(lang, 'stDrill');
      case 'assembly':
        return t(lang, 'stAssembly');
      default:
        return t(lang, 'stInstall');
    }
  };

  const scenarioText = (id: string, scDiscount: number) => {
    if (id === 'aggressive') {
      const delta = Math.max(0, scDiscount - baseScenario.discountPercent);
      const title = t(lang, 'scAggTitle').replace('+7%', `+${delta}%`);
      return { title, sub: t(lang, 'scAggSub') };
    }
    if (id === 'premium') return { title: t(lang, 'scPremTitle'), sub: t(lang, 'scPremSub') };
    return { title: t(lang, 'scCurTitle'), sub: t(lang, 'scCurSub') };
  };

  const isModifiedFromBase =
    settings.markupPercent !== baseScenario.markupPercent ||
    settings.discountPercent !== baseScenario.discountPercent;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <UnplacedAlert packing={packing} lang={lang} unit={unit} showPriceNote />
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">
            <span>{t(lang, 'clientPrice')}</span>
            <DollarSign size={16} color="var(--accent)" />
          </div>
          <div className="kpi-value">{fmtMoney(economics.clientPrice)}</div>
          <div className="kpi-sub">
            {t(lang, 'listPriceLabel')}: <span className="mono">{fmtMoney(economics.priceBeforeDiscount)}</span>
            {settings.discountPercent > 0 ? ` (−${settings.discountPercent}%)` : ''}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>{t(lang, 'totalCost')}</span>
            <Activity size={16} color="var(--cad-cyan)" />
          </div>
          <div className="kpi-value">{fmtMoney(economics.baseCost)}</div>
          <div className="kpi-sub">
            {t(lang, 'breakEven')}: <b className="mono">{fmtMoney(economics.breakEvenPrice)}</b>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>{t(lang, 'netProfit')}</span>
            <TrendingUp
              size={16}
              color={economics.netProfit >= 0 ? 'var(--emerald-text)' : 'var(--rose-text)'}
            />
          </div>
          <div
            className="kpi-value"
            style={{ color: economics.netProfit >= 0 ? 'var(--emerald-text)' : 'var(--rose-text)' }}
          >
            {fmtMoney(economics.netProfit)}
          </div>
          <div className="kpi-sub" style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span className={`badge-tag ${marginStatus.cls}`}>{marginStatus.label}</span>
            <span className="mono">
              ROS {formatNum(economics.marginPercent, 1, lang)}% · ROI {formatNum(economics.roiPercent, 0, lang)}%
            </span>
          </div>
          <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 3 }}>
            {t(lang, 'marginTaxNote')}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>{t(lang, 'shopEfficiency')}</span>
            <Clock size={16} color="var(--accent-text)" />
          </div>
          <div className="kpi-value">{fmtMoney(economics.profitPerHour)}/h</div>
          <div className="kpi-sub mono">
            ~{formatNum(economics.estimatedHours, 1, lang)} h · {fmtMoney(economics.profitPerSheet)} / {t(lang, 'sheets')}
          </div>
          <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 3 }} className="mono">
            {t(lang, 'orderWeight')}: {formatWeight(estimatePackingWeightKg(packing).netKg, unit, lang)} {t(lang, 'netWeight')} /{' '}
            {formatWeight(estimatePackingWeightKg(packing).grossKg, unit, lang)} {t(lang, 'grossWeight')}
          </div>
        </div>
      </div>

      {/* Pricing Scenarios */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">
            <Sparkles size={15} color="var(--accent)" /> {t(lang, 'scenarioTitle')}
          </h3>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t(lang, 'scenarioSub')}</span>
            {isModifiedFromBase && (
              <button className="btn btn-sm" onClick={onResetScenario}>
                {t(lang, 'resetToBase')}
              </button>
            )}
          </div>
        </div>
        <div className="card-body">
          <div className="grid-3">
            {economics.scenarios.map((sc) => {
              const txt = scenarioText(sc.id, sc.discountPercent);
              return (
                <div
                  key={sc.id}
                  style={{
                    border: sc.isCurrent ? '1.5px solid var(--accent)' : '1px solid var(--border)',
                    background: sc.isCurrent ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    borderRadius: 12,
                    padding: 16,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <b style={{ fontSize: 13.5, color: 'var(--text-main)' }}>{txt.title}</b>
                    {sc.isCurrent && <span className="badge-tag badge-amber">{t(lang, 'activeBadge')}</span>}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{txt.sub}</div>
                  <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    {t(lang, 'markup')} {sc.markupPercent}% · {t(lang, 'discount')} {sc.discountPercent}%
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'baseline',
                      marginTop: 6,
                      paddingTop: 8,
                      borderTop: '1px solid var(--border)',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 10.5, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                        {t(lang, 'clientPrice')}
                      </div>
                      <div className="mono" style={{ fontSize: 17, fontWeight: 800 }}>
                        {fmtMoney(sc.clientPrice)}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: 10.5, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                        {t(lang, 'netProfit')}
                      </div>
                      <div
                        className="mono"
                        style={{
                          fontSize: 15.5,
                          fontWeight: 800,
                          color: sc.netProfit >= 0 ? 'var(--emerald-text)' : 'var(--rose-text)',
                        }}
                      >
                        {fmtMoney(sc.netProfit)} ({formatNum(sc.marginPercent, 1, lang)}%)
                      </div>
                    </div>
                  </div>
                  {!sc.isCurrent && (
                    <button
                      className="btn btn-sm"
                      style={{ marginTop: 6 }}
                      onClick={() =>
                        onSettingsChange(
                          {
                            ...settings,
                            markupPercent: sc.markupPercent,
                            discountPercent: sc.discountPercent,
                          },
                          false
                        )
                      }
                    >
                      {t(lang, 'applyScenario')}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Donut & What-If */}
      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <PieChart size={15} color="var(--accent)" /> {t(lang, 'priceStructure')}
            </h3>
            <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              {t(lang, 'edgeBanding')} {formatLengthM(economics.edges.totalMeters, unit, lang)} ·{' '}
              {t(lang, 'cutLength')} {formatLengthM(packing.totalCutLengthM, unit, lang)}
            </span>
          </div>
          <div className="card-body">
            <div style={{ display: 'flex', alignItems: 'center', gap: 24, flexWrap: 'wrap' }}>
              <svg width={186} height={186} viewBox="0 0 186 186" style={{ flexShrink: 0 }}>
                <circle cx={93} cy={93} r={radius} fill="none" stroke="rgba(161,161,170,0.12)" strokeWidth={24} />
                {segments.map((seg) => {
                  const frac = seg.value / totalChartVal;
                  const dash = frac * circumference;
                  const offset = -cumulativeFrac * circumference;
                  cumulativeFrac += frac;
                  if (frac <= 0.001) return null;
                  const isHov = hoveredSeg === seg.label;
                  return (
                    <circle
                      key={seg.label}
                      cx={93}
                      cy={93}
                      r={radius}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth={isHov ? 28 : 22}
                      strokeOpacity={hoveredSeg && !isHov ? 0.35 : 1}
                      strokeDasharray={`${dash} ${circumference}`}
                      strokeDashoffset={offset}
                      transform="rotate(-90 93 93)"
                      style={{ cursor: 'pointer', transition: 'all 0.15s' }}
                      onMouseEnter={() => setHoveredSeg(seg.label)}
                      onMouseLeave={() => setHoveredSeg(null)}
                    />
                  );
                })}
                <text x={93} y={84} textAnchor="middle" fontSize={10} fill="var(--text-muted)" fontWeight={700}>
                  {activeSeg ? activeSeg.label.slice(0, 14).toUpperCase() : t(lang, 'netMarginLabel')}
                </text>
                <text
                  x={93}
                  y={106}
                  textAnchor="middle"
                  fontSize={20}
                  fontFamily="JetBrains Mono, monospace"
                  fontWeight={800}
                  fill={activeSeg ? activeSeg.color : economics.marginPercent >= 0 ? 'var(--text-main)' : 'var(--rose-text)'}
                >
                  {activeSeg
                    ? `${formatNum((activeSeg.value / totalChartVal) * 100, 1)}%`
                    : `${formatNum(economics.marginPercent, 1, lang)}%`}
                </text>
              </svg>

              <div style={{ flex: 1, minWidth: 220, display: 'flex', flexDirection: 'column', gap: 7 }}>
                {segments.map((seg) => {
                  const pct = (seg.value / totalChartVal) * 100;
                  const isHov = hoveredSeg === seg.label;
                  return (
                    <div
                      key={seg.label}
                      onMouseEnter={() => setHoveredSeg(seg.label)}
                      onMouseLeave={() => setHoveredSeg(null)}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontSize: 12.5,
                        padding: '4px 8px',
                        borderRadius: 7,
                        cursor: 'pointer',
                        background: isHov ? 'var(--bg-hover)' : 'transparent',
                        transition: 'background 0.12s',
                      }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-secondary)' }}>
                        <span
                          style={{
                            width: 10,
                            height: 10,
                            borderRadius: 3,
                            background: seg.color,
                            flexShrink: 0,
                          }}
                        />
                        {seg.label}
                      </span>
                      <span className="mono" style={{ fontWeight: 600, color: 'var(--text-main)' }}>
                        {fmtMoney(seg.value)}{' '}
                        <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>({formatNum(pct, 1, lang)}%)</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <ShieldAlert size={15} color="var(--accent)" /> {t(lang, 'whatIfTitle')}
            </h3>
            <span className="badge-tag badge-amber mono">
              {t(lang, 'maxSafeDiscount')}: {formatNum(economics.maxSafeDiscountPercent, 1, lang)}%
            </span>
          </div>
          <div className="card-body">
            <div className="grid-2" style={{ gap: 14, marginBottom: 14 }}>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 600 }}>
                  <span style={{ color: 'var(--text-secondary)' }}>{t(lang, 'markup')}</span>
                  <span className="mono" style={{ color: 'var(--accent-text)' }}>
                    {settings.markupPercent}%
                  </span>
                </div>
                <input
                  className="range-slider"
                  type="range"
                  min={10}
                  max={140}
                  step={1}
                  value={settings.markupPercent}
                  onChange={(e) => update('markupPercent', Number(e.target.value))}
                />
              </div>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 600 }}>
                  <span style={{ color: 'var(--text-secondary)' }}>{t(lang, 'clientDiscount')}</span>
                  <span className="mono" style={{ color: 'var(--cad-cyan)' }}>
                    {settings.discountPercent}%
                  </span>
                </div>
                <input
                  className="range-slider"
                  type="range"
                  min={0}
                  max={25}
                  step={1}
                  value={settings.discountPercent}
                  onChange={(e) => update('discountPercent', Number(e.target.value))}
                />
              </div>
            </div>

            <svg viewBox={`0 0 ${chartW} ${chartH}`} style={{ width: '100%', height: 'auto' }}>
              <defs>
                <linearGradient id="profGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10b981" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#10b981" stopOpacity="0.01" />
                </linearGradient>
              </defs>

              {[0, 0.25, 0.5, 0.75, 1].map((v) => {
                const val = minProf + profRange * (1 - v);
                const y = padT + plotH * v;
                return (
                  <g key={v}>
                    <line x1={padL} y1={y} x2={chartW - padR} y2={y} stroke="var(--border)" strokeWidth={1} />
                    <text
                      x={padL - 8}
                      y={y + 4}
                      textAnchor="end"
                      fontSize={10}
                      fill="var(--text-muted)"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {fmtMoney(val)}
                    </text>
                  </g>
                );
              })}

              <line
                x1={padL}
                y1={zeroY}
                x2={chartW - padR}
                y2={zeroY}
                stroke="#f43f5e"
                strokeWidth={1.5}
                strokeDasharray="5 4"
              />
              <text x={chartW - padR - 4} y={zeroY - 6} textAnchor="end" fontSize={10} fill="#fb7185" fontWeight={700}>
                {t(lang, 'breakEvenLine')}
              </text>

              <path d={areaPath} fill="url(#profGrad)" />
              <path d={linePath} fill="none" stroke="#10b981" strokeWidth={2.5} />

              {[0, 5, 10, 15, 20, 25].map((d) => (
                <text
                  key={d}
                  x={xForDiscount(d)}
                  y={chartH - 10}
                  textAnchor="middle"
                  fontSize={10.5}
                  fill="var(--text-muted)"
                  fontFamily="JetBrains Mono, monospace"
                >
                  −{d}%
                </text>
              ))}

              <line
                x1={currentX}
                y1={padT}
                x2={currentX}
                y2={chartH - padB}
                stroke="#f59e0b"
                strokeWidth={1.3}
                strokeDasharray="3 3"
              />
              <circle
                cx={currentX}
                cy={currentY}
                r={6}
                fill={economics.netProfit >= 0 ? '#f59e0b' : '#f43f5e'}
                stroke="#09090b"
                strokeWidth={2}
              />
            </svg>
          </div>
        </div>
      </div>

      {/* Shop Floor Plan */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">
            <Factory size={15} color="var(--accent)" /> {t(lang, 'shopPlanTitle')}
          </h3>
          <span className="mono" style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--accent-text)' }}>
            {t(lang, 'totalHours')}: {formatNum(economics.estimatedHours, 1, lang)} h (~
            {Math.ceil(economics.estimatedHours / 8)} {t(lang, 'shiftsWord')})
          </span>
        </div>
        <div className="card-body">
          <div
            style={{
              height: 12,
              borderRadius: 999,
              overflow: 'hidden',
              display: 'flex',
              marginBottom: 16,
              background: 'var(--bg-elevated)',
              gap: 2,
            }}
          >
            {economics.stages.map((st) => (
              <div
                key={st.id}
                style={{
                  width: `${(st.hours / Math.max(0.1, economics.estimatedHours)) * 100}%`,
                  background: st.color,
                  borderRadius: 4,
                }}
              />
            ))}
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t(lang, 'colStage')}</th>
                  <th>{t(lang, 'colVolume')}</th>
                  <th style={{ textAlign: 'right' }}>{t(lang, 'colHours')}</th>
                  <th style={{ textAlign: 'right' }}>{t(lang, 'colShare')}</th>
                  <th style={{ textAlign: 'right' }}>{t(lang, 'colStageCost')}</th>
                </tr>
              </thead>
              <tbody>
                {economics.stages.map((st) => (
                  <tr key={st.id}>
                    <td style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 9 }}>
                      <span style={{ width: 9, height: 9, borderRadius: 3, background: st.color }} />
                      {stageName(st.id)}
                    </td>
                    <td className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {st.id === 'install'
                        ? economics.deliveryAndInstallCost > 0
                          ? t(lang, 'crewLabel')
                          : t(lang, 'pickupLabel')
                        : st.metricLabel}
                    </td>
                    <td className="mono" style={{ textAlign: 'right', fontWeight: 600 }}>
                      {formatNum(st.hours, 1, lang)} h
                    </td>
                    <td className="mono" style={{ textAlign: 'right', color: 'var(--text-muted)' }}>
                      {formatNum((st.hours / Math.max(0.1, economics.estimatedHours)) * 100, 0)}%
                    </td>
                    <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>
                      {fmtMoney(st.cost)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Rates & Detailed Breakdown */}
      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <SlidersHorizontal size={15} color="var(--accent)" /> {t(lang, 'tariffsTitle')}
            </h3>
          </div>
          <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="grid-3">
              <div className="form-field">
                <label className="form-label">{t(lang, 'taxMode')}</label>
                <select
                  className="select"
                  value={settings.taxMode}
                  onChange={(e) => update('taxMode', e.target.value as TaxMode)}
                >
                  {(Object.keys(TAX_LABELS) as TaxMode[]).map((k) => (
                    <option key={k} value={k}>
                      {TAX_LABELS[k][lang]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-field">
                <label className="form-label">{t(lang, 'overhead')}</label>
                <NumberInput
                  className="input input-mono"
                  min={0}
                  max={200}
                  value={settings.overheadPercent}
                  onChange={(v) => update('overheadPercent', v)}
                />
              </div>
              <div className="form-field">
                <label className="form-label">{t(lang, 'deliveryInstall')}</label>
                <NumberInput
                  className="input input-mono"
                  min={0}
                  value={settings.deliveryAndInstall}
                  onChange={(v) => update('deliveryAndInstall', v)}
                />
              </div>
            </div>

            <div className="grid-3">
              <div className="form-field">
                <label className="form-label">{t(lang, 'sawRate')}</label>
                <NumberInput
                  className="input input-mono"
                  min={0}
                  value={settings.cutPricePerM}
                  onChange={(v) => update('cutPricePerM', v)}
                />
              </div>
              <div className="form-field">
                <label className="form-label">{t(lang, 'edgeWorkRate')}</label>
                <NumberInput
                  className="input input-mono"
                  min={0}
                  value={settings.edgeWorkPricePerM}
                  onChange={(v) => update('edgeWorkPricePerM', v)}
                />
              </div>
              <div className="form-field">
                <label className="form-label">{t(lang, 'drillRate')}</label>
                <NumberInput
                  className="input input-mono"
                  min={0}
                  value={settings.drillingPricePerPart}
                  onChange={(v) => update('drillingPricePerPart', v)}
                />
              </div>
            </div>

            <div className="grid-3">
              <div className="form-field">
                <label className="form-label">{t(lang, 'pvc04Rate')}</label>
                <NumberInput
                  className="input input-mono"
                  min={0}
                  value={settings.edge04PricePerM}
                  onChange={(v) => update('edge04PricePerM', v)}
                />
              </div>
              <div className="form-field">
                <label className="form-label">{t(lang, 'pvc20Rate')}</label>
                <NumberInput
                  className="input input-mono"
                  min={0}
                  value={settings.edge20PricePerM}
                  onChange={(v) => update('edge20PricePerM', v)}
                />
              </div>
              <div className="form-field">
                <label className="form-label">{t(lang, 'assemblyRate')}</label>
                <NumberInput
                  className="input input-mono"
                  min={0}
                  value={settings.assemblyPricePerPart}
                  onChange={(v) => update('assemblyPricePerPart', v)}
                />
              </div>
            </div>

            <div
              style={{
                padding: '10px 12px',
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
                borderRadius: 9,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11.5 }}>
                <span className="form-label" style={{ margin: 0 }}>{t(lang, 'fxRatesTitle')}</span>
                <span className="mono" style={{ color: 'var(--text-muted)' }}>
                  {t(lang, 'fxUpdated')}: {rates.updatedAt || '—'}
                </span>
              </div>
              <div className="grid-2" style={{ gap: 10 }}>
                <div className="form-field">
                  <label className="form-label">EUR (€)</label>
                  <NumberInput
                    className="input input-mono"
                    min={0.01}
                    max={100}
                    value={rates.EUR}
                    onChange={(v) => onRatesChange({ ...rates, EUR: v, updatedAt: getLocalIsoDate() })}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">GBP (£)</label>
                  <NumberInput
                    className="input input-mono"
                    min={0.01}
                    max={100}
                    value={rates.GBP}
                    onChange={(v) => onRatesChange({ ...rates, GBP: v, updatedAt: getLocalIsoDate() })}
                  />
                </div>
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{t(lang, 'usdInputsHint')}</div>
            </div>

            <div
              style={{
                padding: '10px 12px',
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
                borderRadius: 9,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 12.5 }}>
                <input
                  type="checkbox"
                  checked={settings.creditRemnants}
                  onChange={(e) => update('creditRemnants', e.target.checked)}
                />
                {t(lang, 'creditRemnants')}
              </label>
              <span className="mono" style={{ fontSize: 12.5, color: 'var(--emerald-text)', fontWeight: 700 }}>
                {t(lang, 'savingsLabel')}: {fmtMoney(economics.remnantsCreditValue)}
              </span>
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">{t(lang, 'costDetailTitle')}</h3>
          </div>
          <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <table className="data-table">
              <tbody>
                <tr>
                  <td>
                    {t(lang, 'sheetMaterials')} ({packing.totalSheets} {t(lang, 'sheets')})
                  </td>
                  <td className="mono" style={{ textAlign: 'right' }}>
                    {fmtMoney(economics.sheetsGrossCost)}
                  </td>
                </tr>
                {settings.creditRemnants && economics.remnantsCreditValue > 0 && (
                  <tr style={{ color: 'var(--emerald-text)' }}>
                    <td>
                      {t(lang, 'remnants')} (×{settings.remnantValueFactor})
                    </td>
                    <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>
                      −{fmtMoney(economics.remnantsCreditValue)}
                    </td>
                  </tr>
                )}
                <tr>
                  <td>
                    PVC/ABS Edge (0.4: {formatNum(economics.edges.pvc04Meters, 1, lang)} m · 2.0:{' '}
                    {formatNum(economics.edges.pvc20Meters, 1, lang)} m)
                  </td>
                  <td className="mono" style={{ textAlign: 'right' }}>
                    {fmtMoney(economics.edges.totalEdgeMaterialCost)}
                  </td>
                </tr>
                <tr>
                  <td>{t(lang, 'hardwareTitle')}</td>
                  <td className="mono" style={{ textAlign: 'right' }}>
                    {fmtMoney(economics.hardwareCost)}
                  </td>
                </tr>
                <tr>
                  <td>{t(lang, 'secProduction')}</td>
                  <td className="mono" style={{ textAlign: 'right' }}>
                    {fmtMoney(economics.productionTotalCost)}
                  </td>
                </tr>
                <tr>
                  <td>
                    {t(lang, 'overhead')} ({settings.overheadPercent}%)
                  </td>
                  <td className="mono" style={{ textAlign: 'right' }}>
                    {fmtMoney(economics.overheadCost)}
                  </td>
                </tr>
                <tr style={{ fontWeight: 700, background: 'var(--bg-elevated)' }}>
                  <td>{t(lang, 'totalCost')}</td>
                  <td className="mono" style={{ textAlign: 'right' }}>
                    {fmtMoney(economics.baseCost)}
                  </td>
                </tr>
                <tr>
                  <td>{TAX_LABELS[settings.taxMode][lang]}</td>
                  <td className="mono" style={{ textAlign: 'right', color: 'var(--rose-text)' }}>
                    {fmtMoney(economics.taxAmount)}
                  </td>
                </tr>
              </tbody>
            </table>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              <div className="form-label">{t(lang, 'yieldTitle')}</div>
              {packing.byMaterial.map((m) => {
                const usedPct = m.utilizationPercent;
                const remPct =
                  m.totalSheetAreaM2 > 0 ? (m.totalRemnantAreaM2 / m.totalSheetAreaM2) * 100 : 0;
                const wastePct = Math.max(0, 100 - usedPct - remPct);
                return (
                  <div key={m.material.id}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 12,
                        marginBottom: 4,
                      }}
                    >
                      <span style={{ fontWeight: 600 }}>{m.material.name}</span>
                      <span className="mono" style={{ color: 'var(--text-muted)', fontSize: 11.5 }}>
                        {formatNum(usedPct, 1, lang)}% · {formatNum(remPct, 1, lang)}% · {formatNum(wastePct, 1, lang)}%
                      </span>
                    </div>
                    <div
                      style={{
                        height: 8,
                        borderRadius: 999,
                        overflow: 'hidden',
                        display: 'flex',
                        background: 'var(--bg-elevated)',
                      }}
                    >
                      <div style={{ width: `${usedPct}%`, background: '#38bdf8' }} />
                      <div style={{ width: `${remPct}%`, background: '#10b981' }} />
                      <div style={{ width: `${wastePct}%`, background: 'rgba(161,161,170,0.2)' }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
