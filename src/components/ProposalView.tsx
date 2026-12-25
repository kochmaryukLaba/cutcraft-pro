import React, { useState } from 'react';
import {
  Printer,
  FileSpreadsheet,
  FileJson,
  FileText,
  ClipboardList,
  CheckCircle2,
  Edit3,
  Tag,
} from 'lucide-react';
import {
  CurrencyCode,
  EconomicsResult,
  LanguageCode,
  PackingSummary,
  PartEdges,
  ProjectData,
  ProposalMeta,
} from '../types';
import { getCutDimensions, resolveEdgeThicknessMode, resolveMachine } from '../engine/packer';
import {
  ExchangeRates,
  exportProjectJson,
  formatDisplayCurrency,
  formatNum,
} from '../utils/format';
import { exportProjectCsv } from '../utils/csv';
import { buildQuoteTotals } from '../utils/quoteCalc';
import { encodeCode128B } from '../utils/code128';
import { sanitizeHexColor } from '../utils/security';
import {
  estimatePackingWeightKg,
  formatArea,
  formatDim,
  formatDimPair,
  formatLengthM,
  formatWeight,
  UnitSystem,
} from '../utils/units';
import { TAX_LABELS, t } from '../utils/i18n';
import { SheetSvg } from './SheetSvg';
import { UnplacedAlert } from './UnplacedAlert';
import { NumberInput } from './NumberInput';

interface ProposalViewProps {
  project: ProjectData;
  packing: PackingSummary;
  economics: EconomicsResult;
  currency: CurrencyCode;
  unit?: UnitSystem;
  rates: ExchangeRates;
  lang: LanguageCode;
  onProposalChange: (next: ProposalMeta) => void;
}

const MiniEdgeIcon: React.FC<{ edges: PartEdges }> = ({ edges }) => {
  const stroke = (type: string) =>
    type === 'pvc20' ? '#d97706' : type === 'pvc04' ? '#0284c7' : '#cbd5e1';
  const width = (type: string) => (type === 'pvc20' ? 4 : type === 'pvc04' ? 2.5 : 1);
  return (
    <svg width={44} height={30} viewBox="0 0 44 30" style={{ flexShrink: 0 }}>
      <rect x={4} y={4} width={36} height={22} fill="#f8fafc" />
      <line x1={4} y1={4} x2={40} y2={4} stroke={stroke(edges.top)} strokeWidth={width(edges.top)} />
      <line x1={4} y1={26} x2={40} y2={26} stroke={stroke(edges.bottom)} strokeWidth={width(edges.bottom)} />
      <line x1={4} y1={4} x2={4} y2={26} stroke={stroke(edges.left)} strokeWidth={width(edges.left)} />
      <line x1={40} y1={4} x2={40} y2={26} stroke={stroke(edges.right)} strokeWidth={width(edges.right)} />
    </svg>
  );
};

const Code128Svg: React.FC<{ value: string }> = ({ value }) => {
  const { totalModules, bars } = encodeCode128B(value);
  return (
    <svg
      viewBox={`0 0 ${totalModules} 22`}
      preserveAspectRatio="none"
      style={{ width: '100%', height: 22, display: 'block' }}
      aria-label={`Barcode ${value}`}
    >
      {bars.map((b, i) => (
        <rect key={i} x={b.x} y={0} width={b.w} height={22} fill="#0f172a" />
      ))}
    </svg>
  );
};

const DATE_LOCALE: Record<LanguageCode, string> = {
  en: 'en-US',
  de: 'de-DE',
  es: 'es-ES',
  fr: 'fr-FR',
};

export const ProposalView: React.FC<ProposalViewProps> = ({
  project,
  packing,
  economics,
  currency,
  unit = 'mm',
  rates,
  lang,
  onProposalChange,
}) => {
  const [docMode, setDocMode] = useState<'client' | 'workshop' | 'labels'>('client');
  const [showMetaEditor, setShowMetaEditor] = useState<boolean>(false);

  const meta = project.proposal;
  const accent = sanitizeHexColor(meta.accentColor, '#d97706');
  const updateMeta = <K extends keyof ProposalMeta>(key: K, val: ProposalMeta[K]) => {
    onProposalChange({ ...meta, [key]: val });
  };

  const today = new Date().toLocaleDateString(DATE_LOCALE[lang], {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const quote = buildQuoteTotals(project, economics, currency, rates);
  const fmtDisp = (val: number) => formatDisplayCurrency(val, currency, lang);

  const matMap = new Map(project.materials.map((m) => [m.id, m]));

  const allLabels = packing.byMaterial.flatMap((m) =>
    m.sheets.flatMap((sh) =>
      sh.parts.map((part) => ({
        part,
        material: m.material,
        sheetNumber: sh.sheetIndex + 1,
      }))
    )
  );

  const handlePrint = () => {
    if (packing.totalUnplaced > 0) {
      const msg = t(lang, 'unplacedPrintConfirm').replace('{n}', String(packing.totalUnplaced));
      if (!window.confirm(msg)) return;
    }
    window.print();
  };

  // В немецком существительные всегда с большой буквы
  const lowerLabel = (s: string) => (lang === 'de' ? s : s.toLowerCase());

  const renderQuoteLineLabel = (id: 'materials' | 'hardware' | 'production' | 'delivery') => {
    switch (id) {
      case 'materials':
        return {
          title: t(lang, 'quoteLineMaterials'),
          desc: `${packing.byMaterial.length} ${t(lang, packing.byMaterial.length === 1 ? 'materialOne' : 'materialMany')}, ${formatLengthM(economics.edges.totalMeters, unit, lang)} ${lowerLabel(t(lang, 'edgeBanding'))}`,
        };
      case 'hardware':
        return {
          title: t(lang, 'quoteLineHardware'),
          desc:
            project.hardware.map((h) => h.name.split('(')[0].trim()).slice(0, 4).join(', ') +
            (project.hardware.length > 4 ? ` + ${project.hardware.length - 4}` : ''),
        };
      case 'production':
        return {
          title: t(lang, 'quoteLineProduction'),
          desc: `${packing.totalPartsPlaced} ${t(lang, 'parts')}, ${formatLengthM(packing.totalCutLengthM, unit, lang)} ${lowerLabel(t(lang, 'cutLength'))}`,
        };
      case 'delivery':
        return {
          title: t(lang, 'quoteLineDelivery'),
          desc: t(lang, 'quoteLineDeliveryDesc'),
        };
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <UnplacedAlert packing={packing} lang={lang} unit={unit} showPriceNote />

      <div className="card no-print">
        <div className="card-header">
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              className={`btn ${docMode === 'client' ? 'btn-primary' : ''}`}
              onClick={() => setDocMode('client')}
            >
              <FileText size={15} /> {t(lang, 'tabClientQuote')}
            </button>
            <button
              className={`btn ${docMode === 'workshop' ? 'btn-primary' : ''}`}
              onClick={() => setDocMode('workshop')}
            >
              <ClipboardList size={15} /> {t(lang, 'tabWorkshop')}
            </button>
            <button
              className={`btn ${docMode === 'labels' ? 'btn-primary' : ''}`}
              onClick={() => setDocMode('labels')}
            >
              <Tag size={15} /> {t(lang, 'tabLabels')} ({allLabels.length})
            </button>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn btn-sm" onClick={() => setShowMetaEditor((v) => !v)}>
              <Edit3 size={14} /> {showMetaEditor ? t(lang, 'hideDetails') : t(lang, 'brandDetails')}
            </button>
            <button
              className="btn btn-sm"
              onClick={() => exportProjectCsv(project, packing, economics, currency, rates, lang)}
            >
              <FileSpreadsheet size={14} /> CSV
            </button>
            <button className="btn btn-sm" onClick={() => exportProjectJson(project)}>
              <FileJson size={14} /> JSON
            </button>
            <button className="btn btn-emerald" onClick={handlePrint}>
              <Printer size={15} /> {t(lang, 'printPdf')}
            </button>
          </div>
        </div>

        {showMetaEditor && (
          <div className="card-body" style={{ background: 'var(--bg-elevated)', borderTop: '1px solid var(--border)' }}>
            <div className="grid-3">
              <div className="form-field">
                <label className="form-label">{t(lang, 'companyNameLabel')}</label>
                <input
                  className="input"
                  value={meta.companyName}
                  onChange={(e) => updateMeta('companyName', e.target.value)}
                />
              </div>
              <div className="form-field">
                <label className="form-label">{t(lang, 'companySubtitleLabel')}</label>
                <input
                  className="input"
                  value={meta.companySubtitle}
                  onChange={(e) => updateMeta('companySubtitle', e.target.value)}
                />
              </div>
              <div className="form-field">
                <label className="form-label">{t(lang, 'accentColorLabel')}</label>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input
                    type="color"
                    value={accent}
                    onChange={(e) => updateMeta('accentColor', e.target.value)}
                    style={{ width: 36, height: 32, border: 'none', background: 'transparent', cursor: 'pointer' }}
                  />
                  <input
                    className="input input-mono"
                    value={meta.accentColor}
                    onChange={(e) => updateMeta('accentColor', e.target.value)}
                  />
                </div>
              </div>

              <div className="form-field">
                <label className="form-label">{t(lang, 'companyPhoneLabel')}</label>
                <input
                  className="input"
                  value={meta.companyPhone}
                  onChange={(e) => updateMeta('companyPhone', e.target.value)}
                />
              </div>
              <div className="form-field">
                <label className="form-label">{t(lang, 'companyEmailLabel')}</label>
                <input
                  className="input"
                  value={meta.companyEmail}
                  onChange={(e) => updateMeta('companyEmail', e.target.value)}
                />
              </div>
              <div className="form-field">
                <label className="form-label">{t(lang, 'managerLabel')}</label>
                <input
                  className="input"
                  value={meta.managerName}
                  onChange={(e) => updateMeta('managerName', e.target.value)}
                />
              </div>

              <div className="form-field">
                <label className="form-label">{t(lang, 'customerLabel')}</label>
                <input
                  className="input"
                  value={meta.clientName}
                  onChange={(e) => updateMeta('clientName', e.target.value)}
                />
              </div>
              <div className="form-field">
                <label className="form-label">{t(lang, 'clientPhoneLabel')}</label>
                <input
                  className="input"
                  value={meta.clientPhone}
                  onChange={(e) => updateMeta('clientPhone', e.target.value)}
                />
              </div>
              <div className="form-field">
                <label className="form-label">{t(lang, 'projectLabel')}</label>
                <input
                  className="input"
                  value={meta.projectTitle}
                  onChange={(e) => updateMeta('projectTitle', e.target.value)}
                />
              </div>

              <div className="form-field">
                <label className="form-label">{t(lang, 'orderNoLabel')}</label>
                <input
                  className="input"
                  value={meta.orderNumber}
                  onChange={(e) => updateMeta('orderNumber', e.target.value)}
                />
              </div>
              <div className="form-field">
                <label className="form-label">
                  {t(lang, 'leadTime')} ({t(lang, 'days')})
                </label>
                <NumberInput
                  className="input input-mono"
                  min={0}
                  max={365}
                  integer
                  value={meta.productionDays}
                  onChange={(v) => updateMeta('productionDays', v)}
                />
              </div>
              <div className="form-field">
                <label className="form-label">
                  {t(lang, 'warranty')} ({t(lang, 'months')})
                </label>
                <NumberInput
                  className="input input-mono"
                  min={0}
                  max={120}
                  integer
                  value={meta.warrantyMonths}
                  onChange={(v) => updateMeta('warrantyMonths', v)}
                />
              </div>
              <div className="form-field">
                <label className="form-label">{t(lang, 'depositLabel')}</label>
                <NumberInput
                  className="input input-mono"
                  min={0}
                  max={100}
                  integer
                  value={meta.prepaymentPercent}
                  onChange={(v) => updateMeta('prepaymentPercent', v)}
                />
              </div>
            </div>
            <div className="form-field" style={{ marginTop: 12 }}>
              <label className="form-label">{t(lang, 'notesLabel')}</label>
              <textarea
                className="input"
                rows={2}
                value={meta.notes}
                onChange={(e) => updateMeta('notes', e.target.value)}
              />
            </div>
          </div>
        )}
      </div>

      {/* Crisp White A4 Printable Sheet */}
      <div className="doc-paper">
        {docMode === 'client' && (
          <>
            <div className="doc-header" style={{ borderBottomColor: accent }}>
              <div>
                <div className="doc-badge" style={{ background: `${accent}18`, color: accent }}>
                  {t(lang, 'quoteBadge')} #{meta.orderNumber}
                </div>
                <h1 style={{ margin: '4px 0', fontSize: 24, fontWeight: 800 }}>{meta.companyName}</h1>
                <div style={{ color: '#475569', fontSize: 13 }}>{meta.companySubtitle}</div>
              </div>
              <div style={{ textAlign: 'right', fontSize: 12.5, color: '#475569', lineHeight: 1.65 }}>
                <div><b>{t(lang, 'dateLabel')}:</b> {today}</div>
                {meta.companyPhone && <div><b>{t(lang, 'telLabel')}:</b> {meta.companyPhone}</div>}
                {meta.companyEmail && <div><b>Email:</b> {meta.companyEmail}</div>}
                {meta.managerName && <div><b>{t(lang, 'managerLabel')}:</b> {meta.managerName}</div>}
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 16,
                marginBottom: 22,
                padding: '14px 18px',
                background: '#f8fafc',
                borderRadius: 10,
                border: '1px solid #e2e8f0',
              }}
            >
              <div>
                <div style={{ fontSize: 11, textTransform: 'uppercase', color: '#64748b', fontWeight: 700 }}>
                  {t(lang, 'customerLabel')}
                </div>
                <div style={{ fontSize: 15, fontWeight: 700, marginTop: 2 }}>{meta.clientName || '—'}</div>
                {meta.clientPhone && <div style={{ fontSize: 13, color: '#475569' }}>{meta.clientPhone}</div>}
              </div>
              <div>
                <div style={{ fontSize: 11, textTransform: 'uppercase', color: '#64748b', fontWeight: 700 }}>
                  {t(lang, 'projectLabel')}
                </div>
                <div style={{ fontSize: 15, fontWeight: 700, marginTop: 2 }}>{meta.projectTitle}</div>
                <div style={{ fontSize: 13, color: '#475569' }}>
                  {t(lang, 'leadTime')}: {meta.productionDays} {t(lang, 'days')} · {t(lang, 'warranty')}:{' '}
                  {meta.warrantyMonths} {t(lang, 'months')}
                </div>
              </div>
            </div>

            <h3 style={{ margin: '0 0 8px', fontSize: 15 }}>{t(lang, 'sec1Mat')}</h3>
            <table className="doc-table">
              <thead>
                <tr>
                  <th>{t(lang, 'colPanelName')}</th>
                  <th>{t(lang, 'colCode')}</th>
                  <th>{t(lang, 'colThick')}</th>
                  <th style={{ textAlign: 'right' }}>{t(lang, 'colArea')}</th>
                </tr>
              </thead>
              <tbody>
                {packing.byMaterial.map((m) => (
                  <tr key={m.material.id}>
                    <td style={{ fontWeight: 600 }}>{m.material.name}</td>
                    <td className="mono">{m.material.code}</td>
                    <td>{formatDim(m.material.thickness, unit, lang)}</td>
                    <td className="mono" style={{ textAlign: 'right' }}>
                      {formatArea(m.totalUsedAreaM2, unit, lang)} ({m.sheets.length} {t(lang, 'sheets')})
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <h3 style={{ margin: '20px 0 8px', fontSize: 15 }}>{t(lang, 'sec2Pricing')}</h3>
            <table className="doc-table">
              <thead>
                <tr>
                  <th>{t(lang, 'colStage')}</th>
                  <th>{t(lang, 'colVolume')}</th>
                  <th style={{ textAlign: 'right', width: 160 }}>{t(lang, 'colTotal')}</th>
                </tr>
              </thead>
              <tbody>
                {quote.lines.map((line) => {
                  const info = renderQuoteLineLabel(line.id);
                  return (
                    <tr key={line.id}>
                      <td style={{ fontWeight: 600 }}>{info.title}</td>
                      <td>{info.desc}</td>
                      <td className="mono" style={{ textAlign: 'right', fontWeight: 600 }}>
                        {fmtDisp(line.amountDisplay)}
                      </td>
                    </tr>
                  );
                })}
                <tr style={{ background: '#f8fafc' }}>
                  <td colSpan={2} style={{ textAlign: 'right', fontWeight: 600, color: '#475569' }}>
                    {t(lang, 'subtotalExTax')}
                  </td>
                  <td className="mono" style={{ textAlign: 'right', fontWeight: 600 }}>
                    {fmtDisp(quote.subtotalExTaxDisplay)}
                  </td>
                </tr>
                {project.economics.taxMode !== 'none' && (
                  <tr style={{ background: '#f8fafc' }}>
                    <td colSpan={2} style={{ textAlign: 'right', fontWeight: 600, color: '#475569' }}>
                      {t(lang, 'taxLine')} ({TAX_LABELS[project.economics.taxMode][lang]})
                    </td>
                    <td className="mono" style={{ textAlign: 'right', fontWeight: 600 }}>
                      {fmtDisp(quote.taxDisplay)}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>

            <div className="doc-summary-box print-avoid-break" style={{ borderLeft: `4px solid ${accent}` }}>
              <div>
                <div style={{ fontSize: 13, color: '#475569' }}>
                  {t(lang, 'paymentTerms')}: <b>{meta.prepaymentPercent}%</b> {t(lang, 'deposit')} (
                  {fmtDisp(quote.prepaymentDisplay)}) · <b>{100 - meta.prepaymentPercent}%</b>{' '}
                  {t(lang, 'balance')} ({fmtDisp(quote.balanceDisplay)})
                </div>
                {project.economics.discountPercent > 0 && (
                  <div style={{ fontSize: 12.5, color: '#059669', fontWeight: 600, marginTop: 4 }}>
                    <CheckCircle2 size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                    {t(lang, 'discount')}: {project.economics.discountPercent}% ({fmtDisp(quote.discountDisplay)})
                  </div>
                )}
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 11.5, textTransform: 'uppercase', color: '#64748b', fontWeight: 700 }}>
                  {t(lang, 'totalPayable')}
                </div>
                <div className="mono" style={{ fontSize: 28, fontWeight: 800, color: accent }}>
                  {fmtDisp(quote.totalDisplay)}
                </div>
              </div>
            </div>

            {meta.notes && (
              <div style={{ marginTop: 18, fontSize: 12.5, color: '#475569', lineHeight: 1.55 }}>
                <b>{t(lang, 'notesLabel')}:</b> {meta.notes}
              </div>
            )}

            <div
              className="print-avoid-break"
              style={{
                marginTop: 34,
                paddingTop: 18,
                borderTop: '1px solid #cbd5e1',
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 12.5,
                color: '#475569',
              }}
            >
              <div>{t(lang, 'validDays')}</div>
              <div>{meta.managerName} _______________________</div>
            </div>
          </>
        )}

        {docMode === 'workshop' && (
          <>
            <div className="doc-header">
              <div>
                <div className="doc-badge" style={{ background: '#fef3c7', color: '#92400e' }}>
                  {t(lang, 'workOrderBadge')} #{meta.orderNumber}
                </div>
                <h1 style={{ margin: '4px 0', fontSize: 22, fontWeight: 800 }}>{meta.projectTitle}</h1>
                <div style={{ color: '#475569', fontSize: 13 }}>
                  {t(lang, 'kerf')}: {formatDim(project.cutting.kerf, unit, lang)} · {t(lang, 'trim')}:{' '}
                  {formatDim(project.cutting.trim, unit, lang)} · {packing.totalSheets} {t(lang, 'sheets')} ·{' '}
                  {t(lang, 'cutLength')}: {formatLengthM(packing.totalCutLengthM, unit, lang)} ·{' '}
                  {t(lang, 'orderWeight')}: {formatWeight(estimatePackingWeightKg(packing).netKg, unit, lang)} /{' '}
                  {formatWeight(estimatePackingWeightKg(packing).grossKg, unit, lang)}
                </div>
              </div>
              <div style={{ textAlign: 'right', fontSize: 12.5, color: '#475569' }}>
                <div><b>{t(lang, 'dateLabel')}:</b> {today}</div>
                <div><b>{t(lang, 'leadTime')}:</b> {meta.productionDays} {t(lang, 'days')}</div>
                <div><b>{t(lang, 'managerLabel')}:</b> {meta.managerName}</div>
              </div>
            </div>

            <h3 style={{ margin: '0 0 8px', fontSize: 15 }}>1. {t(lang, 'cutListTitle')}</h3>
            <table className="doc-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>{t(lang, 'colPart')}</th>
                  <th>{t(lang, 'colCode')}</th>
                  <th style={{ textAlign: 'right' }}>
                    {unit === 'in' ? t(lang, 'colSize').replace('(mm)', '(in)') : t(lang, 'colSize')}
                  </th>
                  <th style={{ textAlign: 'right' }}>{t(lang, 'colQty')}</th>
                  <th>{t(lang, 'colEdges')}</th>
                </tr>
              </thead>
              <tbody>
                {project.parts.map((p, i) => {
                  const mat = matMap.get(p.materialId);
                  const fmtE = (et: string) => (et === 'none' ? '—' : et === 'pvc04' ? '0.4' : '2.0');
                  const edgeMode = resolveEdgeThicknessMode(project.cutting);
                  const { cutW, cutH } = getCutDimensions(p, edgeMode);
                  const differs = cutW !== p.width || cutH !== p.height;
                  return (
                    <tr key={p.id}>
                      <td className="mono">{i + 1}</td>
                      <td style={{ fontWeight: 600 }}>{p.name}</td>
                      <td>{mat?.code ?? p.materialId}</td>
                      <td className="mono" style={{ textAlign: 'right' }}>
                        {formatDimPair(cutW, cutH, unit, lang)}
                        {differs && (
                          <div style={{ fontSize: 10.5, color: '#64748b' }}>
                            {t(lang, 'finSizeShort')}: {formatDimPair(p.width, p.height, unit, lang)}
                          </div>
                        )}
                      </td>
                      <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>
                        {p.qty}
                      </td>
                      <td className="mono" style={{ fontSize: 12 }}>
                        {fmtE(p.edges.top)} / {fmtE(p.edges.bottom)} / {fmtE(p.edges.left)} /{' '}
                        {fmtE(p.edges.right)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <h3 style={{ margin: '20px 0 8px', fontSize: 15 }}>
              {t(lang, resolveMachine(project.cutting) === 'saw' ? 'mapsTitleSaw' : 'mapsTitleNesting')}
            </h3>
            {packing.byMaterial.map((m) =>
              m.sheets.map((sh) => (
                <div
                  key={`${m.material.id}-${sh.sheetIndex}`}
                  className="print-avoid-break"
                  style={{ border: '1px solid #cbd5e1', borderRadius: 10, padding: 14, marginBottom: 16 }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 13,
                      fontWeight: 700,
                      marginBottom: 8,
                    }}
                  >
                    <span>
                      {m.material.name} ({m.material.code}) — {t(lang, 'sheetWord')} #{sh.sheetIndex + 1} /{' '}
                      {m.sheets.length}
                    </span>
                    <span className="mono">
                      {formatNum(sh.utilizationPercent, 1, lang)}% · {formatLengthM(sh.cutLengthM, unit, lang)}
                    </span>
                  </div>
                  <SheetSvg
                    sheet={sh}
                    material={m.material}
                    printMode
                    showCuts={resolveMachine(project.cutting) === 'saw'}
                    remnantLabel={t(lang, 'remnantLabel')}
                    unit={unit}
                  />
                </div>
              ))
            )}
          </>
        )}

        {docMode === 'labels' && (
          <>
            <div style={{ marginBottom: 16 }}>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
                {t(lang, 'tabLabels')} — #{meta.orderNumber}
              </h2>
              <div style={{ fontSize: 12, color: '#64748b' }}>
                3×N A4 · {allLabels.length} · 0.4 mm (Blue), 2.0 mm (Amber) · Code 128B
              </div>
            </div>

            <div className="labels-grid">
              {allLabels.map(({ part, material, sheetNumber }) => {
                const barcodeVal = `${meta.orderNumber || 'ORD'}-${part.code}`;
                return (
                  <div key={`${material.id}-${sheetNumber}-${part.uid}`} className="part-label-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span
                        className="mono"
                        style={{
                          fontWeight: 800,
                          fontSize: 12,
                          background: '#0f172a',
                          color: '#fff',
                          padding: '1px 6px',
                          borderRadius: 4,
                        }}
                      >
                        {part.code}
                      </span>
                      <span className="mono" style={{ fontSize: 11, color: '#64748b' }}>
                        {t(lang, 'sheetWord')} #{sheetNumber} · #{part.labelIndex}
                      </span>
                    </div>

                    <div style={{ fontWeight: 700, fontSize: 12.5, lineHeight: 1.25 }}>{part.name}</div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 2 }}>
                      <div>
                        <div className="mono" style={{ fontWeight: 800, fontSize: 15 }}>
                          {formatDimPair(part.origWidth, part.origHeight, unit, lang)}
                        </div>
                        {(part.origWidth !== part.finishedWidth ||
                          part.origHeight !== part.finishedHeight) && (
                          <div className="mono" style={{ fontSize: 10, color: '#64748b' }}>
                            {t(lang, 'finSizeShort')}: {formatDimPair(part.finishedWidth, part.finishedHeight, unit, lang)}
                          </div>
                        )}
                        <div style={{ fontSize: 10.5, color: '#475569' }}>
                          {material.code} · {formatDim(material.thickness, unit, lang)}
                        </div>
                      </div>
                      <MiniEdgeIcon edges={part.origEdges} />
                    </div>

                    <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: 5 }}>
                      <Code128Svg value={barcodeVal} />
                      <div
                        className="mono"
                        style={{ textAlign: 'center', fontSize: 9, color: '#475569', marginTop: 2 }}
                      >
                        {barcodeVal}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
