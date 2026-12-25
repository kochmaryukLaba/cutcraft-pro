import React, { useEffect, useRef, useState } from 'react';
import {
  Scissors,
  Sliders,
  Sparkles,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Award,
  Grid3X3,
  Layers,
  X,
  FileCode2,
} from 'lucide-react';
import {
  CurrencyCode,
  CuttingMachine,
  CuttingSettings,
  EdgeThicknessMode,
  LanguageCode,
  PackingStrategy,
  PackingSummary,
  PlacedPart,
} from '../types';
import { ExchangeRates, formatMoney, formatNum } from '../utils/format';
import { downloadProjectDxf, downloadSheetDxf } from '../utils/dxf';
import { formatArea, formatDim, formatDimPair, formatLengthM, UnitSystem, unitSuffix } from '../utils/units';
import { t } from '../utils/i18n';
import { countAutoVariants, resolveEdgeThicknessMode, resolveMachine } from '../engine/packer';
import { SheetSvg } from './SheetSvg';
import { UnplacedAlert } from './UnplacedAlert';
import { DimInput } from './DimInput';

interface CuttingMapProps {
  projectId: string;
  orderNumber: string;
  packing: PackingSummary;
  settings: CuttingSettings;
  currency: CurrencyCode;
  unit: UnitSystem;
  rates: ExchangeRates;
  lang: LanguageCode;
  onSettingsChange: (next: CuttingSettings) => void;
  /** Использованы в раскрое, но ещё числятся на складе. */
  stockToDeduct: number;
  /** Списаны под заказ, но раскрою больше не нужны. */
  stockToReturn: number;
  onDeductStock: () => void;
  onReturnStock: () => void;
}

export const CuttingMap: React.FC<CuttingMapProps> = ({
  projectId,
  orderNumber,
  packing,
  settings,
  currency,
  unit,
  rates,
  lang,
  onSettingsChange,
  stockToDeduct,
  stockToReturn,
  onDeductStock,
  onReturnStock,
}) => {
  const [selectedMatId, setSelectedMatId] = useState<string>(
    packing.byMaterial[0]?.material.id ?? ''
  );
  const [sheetIdx, setSheetIdx] = useState<number>(0);
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState<boolean>(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [showRemnants, setShowRemnants] = useState<boolean>(true);
  const [showEdges, setShowEdges] = useState<boolean>(true);
  const [showGrid, setShowGrid] = useState<boolean>(false);
  const [showCuts, setShowCuts] = useState<boolean>(true);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const didDragRef = useRef<boolean>(false);
  const pointerDownPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.12 : -0.12;
      setZoom((z) => Math.min(2.4, Math.max(0.5, +(z + delta).toFixed(2))));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    setSelectedUid(null);
    setSheetIdx(0);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setSelectedMatId(packing.byMaterial[0]?.material.id ?? '');
  }, [projectId]);

  useEffect(() => {
    const exists = packing.byMaterial.some((m) => m.material.id === selectedMatId);
    if (!exists && packing.byMaterial.length > 0) {
      setSelectedMatId(packing.byMaterial[0].material.id);
      setSheetIdx(0);
    }
  }, [packing.byMaterial, selectedMatId]);

  const activeMat =
    packing.byMaterial.find((m) => m.material.id === selectedMatId) ?? packing.byMaterial[0];

  const activeSheet = activeMat?.sheets[sheetIdx] ?? activeMat?.sheets[0];

  const selectedPart: PlacedPart | null =
    selectedUid && activeSheet
      ? (activeSheet.parts.find((p) => p.uid === selectedUid) ?? null)
      : null;

  useEffect(() => {
    if (activeMat && sheetIdx >= activeMat.sheets.length) {
      setSheetIdx(0);
    }
  }, [activeMat, sheetIdx]);

  const updateSetting = <K extends keyof CuttingSettings>(key: K, value: CuttingSettings[K]) => {
    onSettingsChange({ ...settings, [key]: value });
  };

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    setDragging(true);
    didDragRef.current = false;
    pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
    setDragStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    const dx = e.clientX - pointerDownPosRef.current.x;
    const dy = e.clientY - pointerDownPosRef.current.y;
    if (Math.hypot(dx, dy) > 4) {
      didDragRef.current = true;
    }
    setPan({ x: e.clientX - dragStart.x, y: e.clientY - dragStart.y });
  };

  const handlePointerUp = () => setDragging(false);

  const machine = resolveMachine(settings);
  const isSaw = machine === 'saw';
  const shownStrategy = isSaw && settings.strategy !== 'guillotine' ? 'auto' : settings.strategy;

  const fmtEdge = (e: string) => (e === 'none' ? '—' : e === 'pvc04' ? '0.4' : '2.0');

  return (
    <div>
      {/* Telemetry Strip */}
      <div className="telemetry-strip">
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: 10,
              background: 'var(--emerald-soft)',
              border: '1px solid rgba(16, 185, 129, 0.3)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--emerald-text)',
            }}
          >
            <Sparkles size={18} />
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-main)' }}>
              {packing.totalSavedSheets > 0
                ? `${t(lang, 'optSaved')} ${packing.totalSavedSheets} ${t(lang, 'optSheetsWord')} — ${formatMoney(packing.totalSavedMoney, currency, { rates, lang })}`
                : t(lang, 'optActive')}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
              {t(lang, 'utilization')}:{' '}
              <b className="mono" style={{ color: 'var(--emerald-text)' }}>
                {formatNum(packing.avgUtilizationPercent, 1, lang)}%
              </b>{' '}
              · {t(lang, 'cutLength')}: <b className="mono">{formatLengthM(packing.totalCutLengthM, unit, lang)}</b> ·{' '}
              {t(lang, 'placed')}:{' '}
              <b className="mono">
                {packing.totalPartsPlaced} {t(lang, 'parts')}
              </b>
            </div>
          </div>
        </div>

        {activeMat && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            {stockToDeduct > 0 && (
              <button className="btn btn-emerald btn-sm" onClick={onDeductStock}>
                {t(lang, 'deductStockBtn')} ({stockToDeduct})
              </button>
            )}
            {stockToReturn > 0 && (
              <button className="btn btn-sm" onClick={onReturnStock}>
                {t(lang, 'returnStockBtn')} ({stockToReturn})
              </button>
            )}
            <span className="badge-tag badge-amber mono">{activeMat.strategyUsed}</span>
            <span className="badge-tag badge-blue mono">
              {t(lang, 'kerf')} {formatDim(settings.kerf, unit, lang)} · {t(lang, 'trim')} {formatDim(settings.trim, unit, lang)}
            </span>
          </div>
        )}
      </div>

      <UnplacedAlert packing={packing} lang={lang} unit={unit} />

      <div className="cutting-layout">
        {/* Left Controls */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">
                <Sliders size={15} color="var(--accent)" /> {t(lang, 'cncParams')}
              </h3>
            </div>
            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
              <div className="form-field">
                <label className="form-label" htmlFor="cutting-machine">
                  {t(lang, 'machine')}
                </label>
                <select
                  id="cutting-machine"
                  className="select"
                  value={machine}
                  onChange={(e) => updateSetting('machine', e.target.value as CuttingMachine)}
                >
                  <option value="saw">{t(lang, 'machineSaw')}</option>
                  <option value="nesting">{t(lang, 'machineNesting')}</option>
                </select>
              </div>

              <div className="form-field">
                <label className="form-label">{t(lang, 'strategy')}</label>
                <select
                  className="select"
                  value={shownStrategy}
                  onChange={(e) => updateSetting('strategy', e.target.value as PackingStrategy)}
                >
                  <option value="auto">
                    {t(lang, 'stratAuto').replace('{n}', String(countAutoVariants(machine)))}
                  </option>
                  <option value="maxrects-bssf" disabled={isSaw}>{t(lang, 'stratBssf')}</option>
                  <option value="maxrects-baf" disabled={isSaw}>{t(lang, 'stratBaf')}</option>
                  <option value="guillotine">{t(lang, 'stratGuil')}</option>
                </select>
                {isSaw && (
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{t(lang, 'sawStrategyHint')}</div>
                )}
              </div>

              <div className="grid-2" style={{ gap: 10 }}>
                <div className="form-field">
                  <label className="form-label">{t(lang, 'kerf')} ({unitSuffix(unit)})</label>
                  <DimInput
                    className="input input-mono"
                    unit={unit}
                    minMm={0}
                    maxMm={25}
                    fine
                    mm={settings.kerf}
                    onChangeMm={(v) => updateSetting('kerf', v)}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">{t(lang, 'trim')} ({unitSuffix(unit)})</label>
                  <DimInput
                    className="input input-mono"
                    unit={unit}
                    minMm={0}
                    maxMm={500}
                    integerMm
                    fine
                    mm={settings.trim}
                    onChangeMm={(v) => updateSetting('trim', v)}
                  />
                </div>
              </div>

              <div className="grid-2" style={{ gap: 10 }}>
                <div className="form-field">
                  <label className="form-label">{t(lang, 'minRemX')} ({unitSuffix(unit)})</label>
                  <DimInput
                    className="input input-mono"
                    unit={unit}
                    minMm={50}
                    maxMm={5000}
                    integerMm
                    mm={settings.minRemnantW}
                    onChangeMm={(v) => updateSetting('minRemnantW', v)}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">{t(lang, 'minRemY')} ({unitSuffix(unit)})</label>
                  <DimInput
                    className="input input-mono"
                    unit={unit}
                    minMm={50}
                    maxMm={5000}
                    integerMm
                    mm={settings.minRemnantH}
                    onChangeMm={(v) => updateSetting('minRemnantH', v)}
                  />
                </div>
              </div>

              <div className="form-field">
                <label className="form-label">{t(lang, 'edgeModeLabel')}</label>
                <select
                  className="select"
                  value={resolveEdgeThicknessMode(settings)}
                  onChange={(e) =>
                    updateSetting('edgeThicknessMode', e.target.value as EdgeThicknessMode)
                  }
                >
                  <option value="cut">{t(lang, 'edgeModeCut')}</option>
                  <option value="finished">{t(lang, 'edgeModeFinished')}</option>
                </select>
              </div>

              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  cursor: 'pointer',
                  fontSize: 12.5,
                  color: 'var(--text-secondary)',
                }}
              >
                <input
                  type="checkbox"
                  checked={settings.respectGrain}
                  onChange={(e) => updateSetting('respectGrain', e.target.checked)}
                />
                {t(lang, 'respectGrain')}
              </label>

              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  cursor: 'pointer',
                  fontSize: 12.5,
                  color: 'var(--text-secondary)',
                }}
              >
                <input
                  type="checkbox"
                  checked={Boolean(settings.useStockRemnants)}
                  onChange={(e) => updateSetting('useStockRemnants', e.target.checked)}
                />
                {t(lang, 'useStockOffcuts')}
              </label>
            </div>
          </div>

          {/* Materials & Sheets */}
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">
                <Scissors size={15} color="var(--accent)" /> {t(lang, 'materialsAndSheets')}
              </h3>
            </div>
            <div className="card-body">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 12 }}>
                {packing.byMaterial.map((m) => {
                  const isActive = m.material.id === activeMat?.material.id;
                  return (
                    <button
                      key={m.material.id}
                      className={`sheet-selector-item ${isActive ? 'active' : ''}`}
                      onClick={() => {
                        setSelectedMatId(m.material.id);
                        setSheetIdx(0);
                        setSelectedUid(null);
                        resetView();
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 12.5 }}>
                        <span
                          style={{
                            width: 11,
                            height: 11,
                            borderRadius: 3,
                            background: m.material.color,
                            border: '1px solid rgba(255,255,255,0.25)',
                            flexShrink: 0,
                          }}
                        />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {m.material.name}
                        </span>
                      </div>
                      <div
                        className="mono"
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: 11,
                          color: 'var(--text-muted)',
                          marginTop: 5,
                        }}
                      >
                        <span>
                          {m.sheets.length} {t(lang, 'sheets')}
                        </span>
                        <span style={{ color: 'var(--emerald-text)' }}>
                          {formatNum(m.utilizationPercent, 1, lang)}%
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {activeMat && (
                <div>
                  <div className="form-label" style={{ marginBottom: 8 }}>
                    {t(lang, 'sheetMaps')} ({activeMat.sheets.length})
                  </div>
                  {activeMat.sheets.map((sh) => {
                    const isCurrent = sh.sheetIndex === sheetIdx;
                    const barColor =
                      sh.utilizationPercent >= 78
                        ? '#10b981'
                        : sh.utilizationPercent >= 55
                          ? '#f59e0b'
                          : '#f43f5e';
                    return (
                      <button
                        key={sh.sheetIndex}
                        className={`sheet-selector-item ${isCurrent ? 'active' : ''}`}
                        onClick={() => {
                          setSheetIdx(sh.sheetIndex);
                          setSelectedUid(null);
                          resetView();
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, fontWeight: 700, alignItems: 'center', gap: 6 }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            {t(lang, 'sheetWord')} #{sh.sheetIndex + 1}
                            {sh.isFromStock && (
                              <span className="badge-tag badge-emerald mono" style={{ fontSize: 9.5 }}>
                                {t(lang, 'stockBadge')}
                              </span>
                            )}
                          </span>
                          <span className="mono">{formatNum(sh.utilizationPercent, 1, lang)}%</span>
                        </div>
                        <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>
                          {sh.parts.length} {t(lang, 'parts')} · {formatLengthM(sh.cutLengthM, unit, lang)} ·{' '}
                          {formatArea(sh.remnantAreaM2, unit, lang)}
                        </div>
                        <div className="progress-bar">
                          <div
                            className="progress-fill"
                            style={{ width: `${Math.min(100, sh.utilizationPercent)}%`, background: barColor }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Algorithm Benchmark */}
          {activeMat && activeMat.benchmarks.length > 0 && (
            <div className="card">
              <div className="card-header">
                <h3 className="card-title">
                  <Award size={15} color="var(--emerald-text)" /> {t(lang, 'benchmarkTitle')}
                </h3>
              </div>
              <div className="card-body" style={{ padding: '10px 14px' }}>
                <table className="data-table" style={{ fontSize: 12 }}>
                  <thead>
                    <tr>
                      <th>{t(lang, 'colStrategy')}</th>
                      <th style={{ textAlign: 'right' }}>{t(lang, 'sheets')}</th>
                      <th style={{ textAlign: 'right' }}>%</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeMat.benchmarks.map((b) => (
                      <tr
                        key={b.name}
                        style={{
                          background: b.isSelected ? 'var(--emerald-soft)' : undefined,
                          color: b.isNaive ? 'var(--text-muted)' : undefined,
                        }}
                      >
                        <td
                          style={{
                            fontWeight: b.isSelected ? 700 : 500,
                            color: b.isSelected ? 'var(--emerald-text)' : undefined,
                          }}
                        >
                          {b.isSelected ? '★ ' : ''}
                          {b.name}
                        </td>
                        <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>
                          {b.sheetsCount}
                        </td>
                        <td className="mono" style={{ textAlign: 'right' }}>
                          {formatNum(b.utilizationPercent, 1, lang)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Right Area: CAD Canvas + Per-Sheet BOM */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">
                  <Layers size={15} color="var(--accent)" />
                  {activeMat ? `${activeMat.material.name} — ${t(lang, 'sheetWord')} #${sheetIdx + 1}` : '—'}
                </h3>
                {activeSheet && (
                  <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 3 }}>
                    {formatDimPair(activeSheet.width, activeSheet.height, unit, lang)} ·{' '}
                    {formatArea(activeSheet.usedAreaM2, unit, lang)} · {t(lang, 'remnants')}:{' '}
                    {formatArea(activeSheet.remnantAreaM2, unit, lang)}
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 11.5, color: 'var(--text-secondary)', flexWrap: 'wrap' }}>
                {activeSheet && activeMat && (
                  <>
                    <button
                      className="btn btn-sm"
                      onClick={() => downloadSheetDxf(activeSheet, activeMat.material, orderNumber, unit)}
                      title={t(lang, 'exportDxf')}
                    >
                      <FileCode2 size={13} /> {t(lang, 'exportDxf')}
                    </button>
                    {packing.totalSheets > 1 && (
                      <button
                        className="btn btn-sm"
                        onClick={() => downloadProjectDxf(packing, orderNumber, unit)}
                        title={t(lang, 'exportAllDxf')}
                      >
                        <FileCode2 size={13} /> {t(lang, 'exportAllDxf')}
                      </button>
                    )}
                  </>
                )}
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 12, height: 3, background: '#38bdf8', borderRadius: 2 }} />
                  0.4 mm
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 12, height: 4, background: '#f59e0b', borderRadius: 2 }} />
                  2.0 mm
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 10, height: 10, border: '1.5px dashed #10b981', borderRadius: 2 }} />
                  {t(lang, 'remnants')}
                </span>
              </div>
            </div>

            <div className="card-body" style={{ padding: 14 }}>
              {activeSheet && activeMat ? (
                <div
                  ref={stageRef}
                  className="cad-stage"
                  style={{ touchAction: 'none' }}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                >
                  {selectedPart && (
                    <div className="cad-inspector" onPointerDown={(e) => e.stopPropagation()}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                        <div>
                          <span className="badge-tag badge-amber mono">
                            #{selectedPart.labelIndex} · {selectedPart.code}
                          </span>
                          <div style={{ fontWeight: 700, fontSize: 13, marginTop: 6 }}>
                            {selectedPart.name}
                          </div>
                        </div>
                        <button
                          className="btn-danger-ghost"
                          onClick={() => setSelectedUid(null)}
                          style={{ padding: 2 }}
                          title={t(lang, 'close')}
                          aria-label={t(lang, 'close')}
                        >
                          <X size={14} />
                        </button>
                      </div>
                      <div
                        className="mono"
                        style={{
                          marginTop: 10,
                          paddingTop: 8,
                          borderTop: '1px solid rgba(255,255,255,0.08)',
                          fontSize: 11.5,
                          display: 'grid',
                          gridTemplateColumns: '1fr 1fr',
                          gap: 6,
                          color: '#a1a1aa',
                        }}
                      >
                        <div style={{ whiteSpace: 'nowrap' }}>
                          {t(lang, 'inspSize')}:{' '}
                          <b style={{ color: '#fff' }}>
                            {formatDimPair(selectedPart.width, selectedPart.height, unit, lang)}
                          </b>
                        </div>
                        <div style={{ whiteSpace: 'nowrap' }}>
                          {t(lang, 'inspArea')}:{' '}
                          <b style={{ color: '#fff' }}>
                            {formatArea((selectedPart.width * selectedPart.height) / 1_000_000, unit, lang)}
                          </b>
                        </div>
                        <div style={{ whiteSpace: 'nowrap' }}>
                          X / Y:{' '}
                          <b style={{ color: '#38bdf8' }}>
                            {formatDim(Math.round(selectedPart.x), unit, lang)},{' '}
                            {formatDim(Math.round(selectedPart.y), unit, lang)}
                          </b>
                        </div>
                        <div style={{ whiteSpace: 'nowrap' }}>
                          {t(lang, 'inspRot')}:{' '}
                          <b style={{ color: selectedPart.rotated ? '#fbbf24' : '#71717a' }}>
                            {selectedPart.rotated ? '90°' : '0°'}
                          </b>
                        </div>
                      </div>
                      <div className="mono" style={{ marginTop: 8, fontSize: 11, color: '#a1a1aa' }}>
                        {t(lang, 'colEdges')}:{' '}
                        <b style={{ color: '#fbbf24' }}>
                          {fmtEdge(selectedPart.edges.top)}/{fmtEdge(selectedPart.edges.bottom)}/
                          {fmtEdge(selectedPart.edges.left)}/{fmtEdge(selectedPart.edges.right)}
                        </b>
                      </div>
                    </div>
                  )}

                  <div
                    style={{
                      width: '100%',
                      maxWidth: 880,
                      transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                      transformOrigin: 'center center',
                      transition: dragging ? 'none' : 'transform 0.12s ease-out',
                    }}
                  >
                    <SheetSvg
                      sheet={activeSheet}
                      material={activeMat.material}
                      selectedUid={selectedPart?.uid}
                      onSelectPart={(p) => {
                        if (didDragRef.current) return;
                        setSelectedUid(p ? p.uid : null);
                      }}
                      showRemnants={showRemnants}
                      showEdges={showEdges}
                      showGrid={showGrid}
                      showCuts={showCuts && isSaw}
                      remnantLabel={t(lang, 'remnantLabel')}
                      unit={unit}
                    />
                  </div>

                  {/* Floating HUD */}
                  <div className="cad-hud" onPointerDown={(e) => e.stopPropagation()}>
                    <button
                      className="cad-hud-btn"
                      onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.15).toFixed(2)))}
                      title={t(lang, 'zoomOut')}
                      aria-label={t(lang, 'zoomOut')}
                    >
                      <ZoomOut size={14} />
                    </button>
                    <span className="mono" style={{ fontSize: 11.5, minWidth: 40, textAlign: 'center', color: '#f4f4f5' }}>
                      {Math.round(zoom * 100)}%
                    </span>
                    <button
                      className="cad-hud-btn"
                      onClick={() => setZoom((z) => Math.min(2.4, +(z + 0.15).toFixed(2)))}
                      title={t(lang, 'zoomIn')}
                      aria-label={t(lang, 'zoomIn')}
                    >
                      <ZoomIn size={14} />
                    </button>
                    <button
                      className="cad-hud-btn"
                      onClick={resetView}
                      title={t(lang, 'resetView')}
                      aria-label={t(lang, 'resetView')}
                    >
                      <Maximize2 size={13} />
                    </button>

                    <div className="cad-hud-sep" />

                    <button
                      className={`cad-hud-btn ${showRemnants ? 'active' : ''}`}
                      onClick={() => setShowRemnants((v) => !v)}
                    >
                      {t(lang, 'remnants')}
                    </button>
                    <button
                      className={`cad-hud-btn ${showEdges ? 'active' : ''}`}
                      onClick={() => setShowEdges((v) => !v)}
                    >
                      {t(lang, 'edgeBanding')}
                    </button>
                    <button
                      className={`cad-hud-btn ${showGrid ? 'active' : ''}`}
                      onClick={() => setShowGrid((v) => !v)}
                    >
                      <Grid3X3 size={13} /> {t(lang, 'grid')}
                    </button>
                    {isSaw && (
                      <button
                        className={`cad-hud-btn ${showCuts ? 'active' : ''}`}
                        onClick={() => setShowCuts((v) => !v)}
                      >
                        <Scissors size={13} /> {t(lang, 'cutLines')}
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div style={{ textAlign: 'center', padding: 48, color: 'var(--text-muted)' }}>—</div>
              )}
            </div>
          </div>

          {/* Per-sheet parts table */}
          {activeSheet && (
            <div className="card">
              <div className="card-header">
                <h3 className="card-title">
                  {t(lang, 'sheetPartsTitle')} #{sheetIdx + 1}
                  <span className="nav-tab-badge">
                    {activeSheet.parts.length} {t(lang, 'parts')}
                  </span>
                </h3>
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  {t(lang, 'sheetPartsHint')}
                </span>
              </div>
              <div className="table-wrap" style={{ maxHeight: 270, overflowY: 'auto' }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th style={{ width: 54 }}>#</th>
                      <th style={{ width: 84 }}>{t(lang, 'colCode')}</th>
                      <th>{t(lang, 'colPart')}</th>
                      <th style={{ textAlign: 'right' }}>
                        {unit === 'in' ? t(lang, 'colSize').replace('(mm)', '(in)') : t(lang, 'colSize')}
                      </th>
                      <th style={{ textAlign: 'right' }}>X, Y</th>
                      <th>{t(lang, 'colEdges')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeSheet.parts.map((p) => {
                      const isSel = selectedPart?.uid === p.uid;
                      return (
                        <tr
                          key={p.uid}
                          onClick={() => setSelectedUid(isSel ? null : p.uid)}
                          style={{
                            cursor: 'pointer',
                            background: isSel ? 'var(--accent-soft)' : undefined,
                          }}
                        >
                          <td className="mono" style={{ fontWeight: 700, color: isSel ? 'var(--accent-text)' : undefined }}>
                            #{p.labelIndex}
                          </td>
                          <td className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            {p.code}
                          </td>
                          <td style={{ fontWeight: 600 }}>
                            {p.name}
                            {p.rotated && (
                              <span className="badge-tag badge-amber" style={{ marginLeft: 7 }}>
                                ↻ 90°
                              </span>
                            )}
                          </td>
                          <td className="mono" style={{ textAlign: 'right' }}>
                            {formatDimPair(p.width, p.height, unit, lang)}
                          </td>
                          <td className="mono" style={{ textAlign: 'right', color: 'var(--text-muted)' }}>
                            {formatDim(Math.round(p.x), unit, lang)}, {formatDim(Math.round(p.y), unit, lang)}
                          </td>
                          <td className="mono" style={{ fontSize: 12 }}>
                            {fmtEdge(p.edges.top)} / {fmtEdge(p.edges.bottom)} / {fmtEdge(p.edges.left)} /{' '}
                            {fmtEdge(p.edges.right)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
