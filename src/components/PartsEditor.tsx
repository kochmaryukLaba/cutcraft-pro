import React, { useState } from 'react';
import {
  Copy,
  Plus,
  Trash2,
  Layers,
  Package,
  Wrench,
  RotateCw,
  Box,
  FileSpreadsheet,
  Search,
} from 'lucide-react';
import {
  CurrencyCode,
  EdgeType,
  HardwareCategory,
  HardwareItem,
  LanguageCode,
  MaterialSheet,
  PartEdges,
  PartItem,
  ProjectData,
} from '../types';
import { ExchangeRates, formatMoney } from '../utils/format';
import { mmToUnit, UnitSystem, unitSuffix, unitToMm } from '../utils/units';
import { PANEL_CATALOG } from '../data/panelCatalog';
import { HARDWARE_CAT_LABELS, t } from '../utils/i18n';
import { DimInput } from './DimInput';
import { NumberInput } from './NumberInput';

interface PartsEditorProps {
  materials: MaterialSheet[];
  parts: PartItem[];
  hardware: HardwareItem[];
  currency: CurrencyCode;
  unit: UnitSystem;
  rates: ExchangeRates;
  lang: LanguageCode;
  onMaterialsChange: (next: MaterialSheet[]) => void;
  onPartsChange: (next: PartItem[]) => void;
  onHardwareChange: (next: HardwareItem[]) => void;
  onProjectChange: (updater: (prev: ProjectData) => ProjectData) => void;
  onOpenCabinetBuilder: () => void;
  onOpenCsvImport: () => void;
  onNotifyUndo?: (message: string, undo: () => void) => void;
}

const NEXT_EDGE: Record<EdgeType, EdgeType> = {
  none: 'pvc04',
  pvc04: 'pvc20',
  pvc20: 'none',
};

/** Возвращает удалённое на прежние места, не трогая более поздние правки. */
function restoreItems<T extends { id: string }>(list: T[], isRemoved: (item: T) => boolean) {
  const removed = list.flatMap((item, index) => (isRemoved(item) ? [{ item, index }] : []));
  return (current: T[]): T[] => {
    const next = [...current];
    for (const { item, index } of removed) {
      if (!next.some((x) => x.id === item.id)) next.splice(index, 0, item);
    }
    return next;
  };
}

export const PartsEditor: React.FC<PartsEditorProps> = ({
  materials,
  parts,
  hardware,
  currency,
  unit,
  rates,
  lang,
  onMaterialsChange,
  onPartsChange,
  onHardwareChange,
  onProjectChange,
  onOpenCabinetBuilder,
  onOpenCsvImport,
  onNotifyUndo,
}) => {
  const fmtMoney = (usd: number) => formatMoney(usd, currency, { rates, lang });
  const uLabel = unitSuffix(unit);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMatId, setFilterMatId] = useState<string>('all');
  const [selectedPartIds, setSelectedPartIds] = useState<Set<string>>(() => new Set());

  const addFromCatalog = (catalogIdx: number) => {
    const preset = PANEL_CATALOG[catalogIdx];
    if (!preset) return;
    onMaterialsChange([
      ...materials,
      {
        id: `mat-${Date.now()}`,
        name: preset.name,
        code: preset.code,
        thickness: preset.thickness,
        width: preset.width,
        height: preset.height,
        pricePerSheet: preset.pricePerSheet,
        hasGrain: preset.hasGrain,
        color: preset.color,
        edgeColor: preset.edgeColor,
      },
    ]);
  };

  const togglePartSelected = (id: string) => {
    setSelectedPartIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const applyBulkMaterial = (materialId: string) => {
    if (!materialId || selectedPartIds.size === 0) return;
    onPartsChange(parts.map((p) => (selectedPartIds.has(p.id) ? { ...p, materialId } : p)));
  };

  const applyBulkEdges = (preset: 'all04' | 'all20' | 'front20' | 'clear') => {
    if (selectedPartIds.size === 0) return;
    const edgeMap: Record<typeof preset, PartEdges> = {
      all04: { top: 'pvc04', bottom: 'pvc04', left: 'pvc04', right: 'pvc04' },
      all20: { top: 'pvc20', bottom: 'pvc20', left: 'pvc20', right: 'pvc20' },
      front20: { top: 'pvc20', bottom: 'none', left: 'none', right: 'none' },
      clear: { top: 'none', bottom: 'none', left: 'none', right: 'none' },
    };
    const nextEdges = edgeMap[preset];
    onPartsChange(
      parts.map((p) => (selectedPartIds.has(p.id) ? { ...p, edges: { ...nextEdges } } : p))
    );
  };

  const applyBulkRotate = (allowRotate: boolean) => {
    if (selectedPartIds.size === 0) return;
    onPartsChange(parts.map((p) => (selectedPartIds.has(p.id) ? { ...p, allowRotate } : p)));
  };

  const duplicateSelectedParts = () => {
    if (selectedPartIds.size === 0) return;
    const now = Date.now();
    const copies = parts
      .filter((p) => selectedPartIds.has(p.id))
      .map((p, idx) => ({
        ...p,
        id: `p-${now}-${idx}`,
        name: `${p.name} (copy)`,
        edges: { ...p.edges },
      }));
    onPartsChange([...parts, ...copies]);
  };

  const deleteSelectedParts = () => {
    if (selectedPartIds.size === 0) return;
    const count = selectedPartIds.size;
    const restore = restoreItems(parts, (p) => selectedPartIds.has(p.id));
    onPartsChange(parts.filter((p) => !selectedPartIds.has(p.id)));
    setSelectedPartIds(new Set());
    onNotifyUndo?.(`${t(lang, 'deletedItem')}: ${count} ${t(lang, 'parts')}`, () =>
      onProjectChange((prev) => ({ ...prev, parts: restore(prev.parts) }))
    );
  };

  const updateMaterial = (id: string, patch: Partial<MaterialSheet>) => {
    onMaterialsChange(materials.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  };

  const addMaterial = () => {
    const isUs = unit === 'in';
    onMaterialsChange([
      ...materials,
      {
        id: `mat-${Date.now()}`,
        name: isUs ? 'Baltic Birch Plywood 3/4" (4×8 ft)' : 'MFC 16mm — New Decor',
        code: isUs ? 'PLY-4X8' : 'NEW-16',
        thickness: isUs ? 19 : 16,
        width: isUs ? 2438 : 2800,
        height: isUs ? 1219 : 2070,
        pricePerSheet: isUs ? 84 : 68,
        hasGrain: false,
        color: '#d4a373',
        edgeColor: '#9c6644',
      },
    ]);
  };

  const deleteMaterial = (id: string) => {
    if (materials.length <= 1) return;
    const target = materials.find((m) => m.id === id);
    const linked = parts.filter((p) => p.materialId === id);
    if (linked.length > 0) {
      const ok = window.confirm(
        `${t(lang, 'confirmDeleteMaterial')} ${linked.length} ${t(lang, 'parts')} (${target?.name ?? id})`
      );
      if (!ok) return;
    }
    const restore = restoreItems(materials, (m) => m.id === id);
    const fallbackId = materials.find((m) => m.id !== id)!.id;
    onProjectChange((prev) => ({
      ...prev,
      materials: prev.materials.filter((m) => m.id !== id),
      parts: prev.parts.map((p) => (p.materialId === id ? { ...p, materialId: fallbackId } : p)),
    }));
    if (linked.length === 0 && target) {
      onNotifyUndo?.(`${t(lang, 'deletedItem')}: ${target.name}`, () =>
        onProjectChange((prev) => ({ ...prev, materials: restore(prev.materials) }))
      );
    }
  };

  const updatePart = (id: string, patch: Partial<PartItem>) => {
    onPartsChange(parts.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  const cycleEdge = (part: PartItem, side: keyof PartEdges) => {
    updatePart(part.id, {
      edges: { ...part.edges, [side]: NEXT_EDGE[part.edges[side]] },
    });
  };

  const addPart = () => {
    const firstMat = filterMatId !== 'all' ? filterMatId : (materials[0]?.id ?? '');
    onPartsChange([
      ...parts,
      {
        id: `p-${Date.now()}`,
        name: 'New Panel Part',
        materialId: firstMat,
        width: 600,
        height: 400,
        qty: 2,
        allowRotate: true,
        edges: { top: 'pvc20', bottom: 'none', left: 'none', right: 'none' },
      },
    ]);
  };

  const duplicatePart = (part: PartItem) => {
    onPartsChange([
      ...parts,
      {
        ...part,
        id: `p-${Date.now()}`,
        name: `${part.name} (copy)`,
        edges: { ...part.edges },
      },
    ]);
  };

  const deletePart = (id: string) => {
    const target = parts.find((p) => p.id === id);
    const restore = restoreItems(parts, (p) => p.id === id);
    onPartsChange(parts.filter((p) => p.id !== id));
    if (target) {
      onNotifyUndo?.(`${t(lang, 'deletedItem')}: ${target.name}`, () =>
        onProjectChange((prev) => ({ ...prev, parts: restore(prev.parts) }))
      );
    }
  };

  const updateHardware = (id: string, patch: Partial<HardwareItem>) => {
    onHardwareChange(hardware.map((h) => (h.id === id ? { ...h, ...patch } : h)));
  };

  const addHardware = () => {
    onHardwareChange([
      ...hardware,
      {
        id: `h-${Date.now()}`,
        name: 'New Hardware Fitting',
        unit: 'pcs',
        qty: 4,
        unitPrice: 5.5,
        category: 'other',
      },
    ]);
  };

  const deleteHardware = (id: string) => {
    const target = hardware.find((h) => h.id === id);
    const restore = restoreItems(hardware, (h) => h.id === id);
    onHardwareChange(hardware.filter((h) => h.id !== id));
    if (target) {
      onNotifyUndo?.(`${t(lang, 'deletedItem')}: ${target.name}`, () =>
        onProjectChange((prev) => ({ ...prev, hardware: restore(prev.hardware) }))
      );
    }
  };

  const filteredParts = parts.filter((p) => {
    if (filterMatId !== 'all' && p.materialId !== filterMatId) return false;
    if (searchQuery.trim() && !p.name.toLowerCase().includes(searchQuery.trim().toLowerCase())) {
      return false;
    }
    return true;
  });

  const totalPartsQty = parts.reduce((s, p) => s + Math.max(0, p.qty), 0);
  const totalHardwareSum = hardware.reduce((s, h) => s + h.qty * h.unitPrice, 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Sheet Materials */}
      <section className="card">
        <div className="card-header">
          <h2 className="card-title">
            <Layers size={16} color="var(--accent)" />
            {t(lang, 'sheetMaterials')}
            <span className="nav-tab-badge">{materials.length}</span>
          </h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <select
              className="select"
              style={{ width: 220, height: 32, fontSize: 12 }}
              value=""
              aria-label={t(lang, 'fromCatalog')}
              onChange={(e) => {
                if (e.target.value !== '') addFromCatalog(Number(e.target.value));
              }}
            >
              <option value="">{t(lang, 'catalogSelectHint')}</option>
              {PANEL_CATALOG.map((preset, idx) => (
                <option key={preset.code} value={idx}>
                  [{preset.region}] {preset.name}
                </option>
              ))}
            </select>
            <button className="btn btn-sm" onClick={addMaterial}>
              <Plus size={14} /> {t(lang, 'addMaterial')}
            </button>
          </div>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: 38 }}>{t(lang, 'colColor')}</th>
                <th>{t(lang, 'colPanelName')}</th>
                <th style={{ width: 120 }}>{t(lang, 'colCode')}</th>
                <th style={{ width: 82 }}>{t(lang, 'colThick')} {uLabel}</th>
                <th style={{ width: 100 }}>{t(lang, 'colLength').replace('mm', uLabel)}</th>
                <th style={{ width: 100 }}>{t(lang, 'colWidth').replace('mm', uLabel)}</th>
                <th style={{ width: 124 }}>{t(lang, 'colSheetPrice')}</th>
                <th style={{ width: 120 }}>{t(lang, 'colGrain')}</th>
                <th style={{ width: 40 }} />
              </tr>
            </thead>
            <tbody>
              {materials.map((m) => (
                <tr key={m.id}>
                  <td>
                    <input
                      type="color"
                      value={m.color}
                      onChange={(e) => updateMaterial(m.id, { color: e.target.value })}
                      style={{ width: 24, height: 24, border: 'none', background: 'transparent', cursor: 'pointer' }}
                    />
                  </td>
                  <td>
                    <input
                      className="cell-input"
                      style={{ fontWeight: 600 }}
                      value={m.name}
                      onChange={(e) => updateMaterial(m.id, { name: e.target.value })}
                    />
                  </td>
                  <td>
                    <input
                      className="cell-input mono"
                      value={m.code}
                      onChange={(e) => updateMaterial(m.id, { code: e.target.value })}
                    />
                  </td>
                  <td>
                    <DimInput
                      className="cell-input input-mono"
                      unit={unit}
                      fine
                      minMm={1}
                      maxMm={100}
                      mm={m.thickness}
                      onChangeMm={(v) => updateMaterial(m.id, { thickness: v })}
                    />
                  </td>
                  <td>
                    <NumberInput
                      className="cell-input input-mono"
                      min={unit === 'in' ? 2 : 50}
                      max={unit === 'in' ? 400 : 10000}
                      integer={unit === 'mm'}
                      value={mmToUnit(m.width, unit)}
                      onChange={(v) => updateMaterial(m.id, { width: unitToMm(v, unit) })}
                    />
                  </td>
                  <td>
                    <NumberInput
                      className="cell-input input-mono"
                      min={unit === 'in' ? 2 : 50}
                      max={unit === 'in' ? 400 : 10000}
                      integer={unit === 'mm'}
                      value={mmToUnit(m.height, unit)}
                      onChange={(v) => updateMaterial(m.id, { height: unitToMm(v, unit) })}
                    />
                  </td>
                  <td>
                    <NumberInput
                      className="cell-input input-mono"
                      min={0}
                      value={m.pricePerSheet}
                      onChange={(v) => updateMaterial(m.id, { pricePerSheet: v })}
                    />
                  </td>
                  <td>
                    <label
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        cursor: 'pointer',
                        fontSize: 12,
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={m.hasGrain}
                        onChange={(e) => updateMaterial(m.id, { hasGrain: e.target.checked })}
                      />
                      {m.hasGrain ? t(lang, 'grainYes') : t(lang, 'grainNo')}
                    </label>
                  </td>
                  <td>
                    <button
                      className="btn-danger-ghost"
                      onClick={() => deleteMaterial(m.id)}
                      disabled={materials.length <= 1}
                      title={t(lang, 'delete')}
                      aria-label={`${t(lang, 'delete')} ${m.name}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Cut List */}
      <section className="card">
        <div className="card-header">
          <h2 className="card-title">
            <Package size={16} color="var(--accent)" />
            {t(lang, 'cutListTitle')}
            <span className="nav-tab-badge">
              {parts.length} / {totalPartsQty} {t(lang, 'parts')}
            </span>
          </h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn btn-emerald btn-sm" onClick={onOpenCabinetBuilder}>
              <Box size={14} /> {t(lang, 'cabinetBuilder')}
            </button>
            <button className="btn btn-sm" onClick={onOpenCsvImport}>
              <FileSpreadsheet size={14} /> {t(lang, 'importCsv')}
            </button>
            <button className="btn btn-primary btn-sm" onClick={addPart}>
              <Plus size={14} /> {t(lang, 'addPart')}
            </button>
          </div>
        </div>

        <div
          style={{
            padding: '10px 18px',
            background: 'var(--bg-elevated)',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', width: 220 }}>
              <Search
                size={14}
                color="var(--text-muted)"
                style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }}
              />
              <input
                className="input"
                style={{ paddingLeft: 30 }}
                placeholder={t(lang, 'searchParts')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <select
              className="select"
              style={{ width: 230 }}
              value={filterMatId}
              onChange={(e) => setFilterMatId(e.target.value)}
            >
              <option value="all">
                {t(lang, 'allMaterials')} ({materials.length})
              </option>
              {materials.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-muted)' }}>
            <span>{t(lang, 'edgeHint')}</span>
            <span className="edge-pill pvc04" style={{ width: 'auto', padding: '0 6px' }}>0.4</span>
            <span className="edge-pill pvc20" style={{ width: 'auto', padding: '0 6px' }}>2.0</span>
          </div>
        </div>

        {(() => {
          const activeSelected = filteredParts.filter((p) => selectedPartIds.has(p.id));
          if (selectedPartIds.size === 0) return null;
          return (
            <div
              style={{
                padding: '8px 18px',
                background: 'var(--accent-soft)',
                borderBottom: '1px solid var(--border)',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <span className="badge-tag badge-amber mono" style={{ fontWeight: 700 }}>
                {t(lang, 'selectedCount').replace('{n}', String(selectedPartIds.size))}
                {activeSelected.length !== selectedPartIds.size ? ` (${activeSelected.length})` : ''}
              </span>
              <select
                className="select"
                style={{ width: 175, height: 30, fontSize: 12 }}
                value=""
                aria-label={t(lang, 'bulkMaterial')}
                onChange={(e) => {
                  if (e.target.value) applyBulkMaterial(e.target.value);
                }}
              >
                <option value="">{t(lang, 'bulkMaterial')}</option>
                {materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
              <select
                className="select"
                style={{ width: 150, height: 30, fontSize: 12 }}
                value=""
                aria-label={t(lang, 'bulkEdges')}
                onChange={(e) => {
                  if (e.target.value) {
                    applyBulkEdges(e.target.value as 'all04' | 'all20' | 'front20' | 'clear');
                  }
                }}
              >
                <option value="">{t(lang, 'bulkEdges')}</option>
                <option value="front20">{t(lang, 'bulkEdgeFront20')}</option>
                <option value="all04">{t(lang, 'bulkEdgeAll04')}</option>
                <option value="all20">{t(lang, 'bulkEdgeAll20')}</option>
                <option value="clear">{t(lang, 'bulkEdgeClear')}</option>
              </select>
              <button className="btn btn-sm" onClick={() => applyBulkRotate(true)}>
                <RotateCw size={12} /> {t(lang, 'bulkRotateOn')}
              </button>
              <button className="btn btn-sm" onClick={() => applyBulkRotate(false)}>
                {t(lang, 'bulkRotateOff')}
              </button>
              <button className="btn btn-sm" onClick={duplicateSelectedParts}>
                <Copy size={12} /> {t(lang, 'bulkDuplicate')}
              </button>
              <button
                className="btn btn-sm"
                style={{ color: 'var(--rose-text)', borderColor: 'rgba(244,63,94,0.35)' }}
                onClick={deleteSelectedParts}
              >
                <Trash2 size={12} /> {t(lang, 'bulkDelete')}
              </button>
            </div>
          );
        })()}

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: 32, textAlign: 'center' }}>
                  <input
                    type="checkbox"
                    aria-label={t(lang, 'selectAll')}
                    checked={
                      filteredParts.length > 0 &&
                      filteredParts.every((p) => selectedPartIds.has(p.id))
                    }
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedPartIds(new Set(filteredParts.map((p) => p.id)));
                      } else {
                        setSelectedPartIds(new Set());
                      }
                    }}
                  />
                </th>
                <th>{t(lang, 'colPart')}</th>
                <th style={{ width: 230 }}>{t(lang, 'colMaterial')}</th>
                <th style={{ width: 92 }}>{t(lang, 'colLength').replace('mm', uLabel)}</th>
                <th style={{ width: 92 }}>{t(lang, 'colWidth').replace('mm', uLabel)}</th>
                <th style={{ width: 68 }}>{t(lang, 'colQty')}</th>
                <th style={{ width: 78, textAlign: 'center' }}>{t(lang, 'colRotate')}</th>
                <th style={{ width: 124 }}>{t(lang, 'colEdges')}</th>
                <th style={{ width: 68 }} />
              </tr>
            </thead>
            <tbody>
              {filteredParts.map((p) => (
                <tr
                  key={p.id}
                  style={{ background: selectedPartIds.has(p.id) ? 'var(--accent-soft)' : undefined }}
                >
                  <td style={{ textAlign: 'center' }}>
                    <input
                      type="checkbox"
                      aria-label={`${t(lang, 'select')} ${p.name}`}
                      checked={selectedPartIds.has(p.id)}
                      onChange={() => togglePartSelected(p.id)}
                    />
                  </td>
                  <td>
                    <input
                      className="cell-input"
                      style={{ fontWeight: 500 }}
                      value={p.name}
                      onChange={(e) => updatePart(p.id, { name: e.target.value })}
                    />
                  </td>
                  <td>
                    <select
                      className="cell-select"
                      value={p.materialId}
                      onChange={(e) => updatePart(p.id, { materialId: e.target.value })}
                    >
                      {materials.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <NumberInput
                      className="cell-input input-mono"
                      min={unit === 'in' ? 0.5 : 10}
                      max={unit === 'in' ? 400 : 10000}
                      value={mmToUnit(p.width, unit)}
                      onChange={(v) => updatePart(p.id, { width: unitToMm(v, unit) })}
                    />
                  </td>
                  <td>
                    <NumberInput
                      className="cell-input input-mono"
                      min={unit === 'in' ? 0.5 : 10}
                      max={unit === 'in' ? 400 : 10000}
                      value={mmToUnit(p.height, unit)}
                      onChange={(v) => updatePart(p.id, { height: unitToMm(v, unit) })}
                    />
                  </td>
                  <td>
                    <NumberInput
                      className="cell-input input-mono"
                      min={1}
                      max={10000}
                      integer
                      value={p.qty}
                      onChange={(v) => updatePart(p.id, { qty: v })}
                    />
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    <button
                      className="btn btn-sm"
                      style={{
                        padding: '4px 8px',
                        color: p.allowRotate ? 'var(--emerald-text)' : 'var(--text-muted)',
                        borderColor: p.allowRotate ? 'rgba(16,185,129,0.35)' : 'var(--border)',
                        background: p.allowRotate ? 'var(--emerald-soft)' : 'transparent',
                      }}
                      onClick={() => updatePart(p.id, { allowRotate: !p.allowRotate })}
                      title={t(lang, 'colRotate')}
                      aria-label={`${t(lang, 'colRotate')} ${p.name}`}
                    >
                      <RotateCw size={13} />
                    </button>
                  </td>
                  <td>
                    <div className="edge-grid">
                      {(
                        [
                          ['top', 'T'],
                          ['bottom', 'B'],
                          ['left', 'L'],
                          ['right', 'R'],
                        ] as const
                      ).map(([side, label]) => (
                        <button
                          key={side}
                          type="button"
                          className={`edge-pill ${p.edges[side] !== 'none' ? p.edges[side] : ''}`}
                          onClick={() => cycleEdge(p, side)}
                        >
                          {p.edges[side] === 'none'
                            ? label
                            : p.edges[side] === 'pvc04'
                              ? '0.4'
                              : '2.0'}
                        </button>
                      ))}
                    </div>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 2 }}>
                      <button
                        className="btn-danger-ghost"
                        onClick={() => duplicatePart(p)}
                        title={t(lang, 'duplicate')}
                        aria-label={`${t(lang, 'duplicate')} ${p.name}`}
                      >
                        <Copy size={13} />
                      </button>
                      <button
                        className="btn-danger-ghost"
                        onClick={() => deletePart(p.id)}
                        title={t(lang, 'delete')}
                        aria-label={`${t(lang, 'delete')} ${p.name}`}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Hardware BOM */}
      <section className="card">
        <div className="card-header">
          <h2 className="card-title">
            <Wrench size={16} color="var(--accent)" />
            {t(lang, 'hardwareTitle')}
            <span className="nav-tab-badge">{fmtMoney(totalHardwareSum)}</span>
          </h2>
          <button className="btn btn-sm" onClick={addHardware}>
            <Plus size={14} /> {t(lang, 'addHardware')}
          </button>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>{t(lang, 'colPart')}</th>
                <th style={{ width: 150 }}>{t(lang, 'colCategory')}</th>
                <th style={{ width: 84 }}>{t(lang, 'colQty')}</th>
                <th style={{ width: 84 }}>{t(lang, 'colUnit')}</th>
                <th style={{ width: 120 }}>{t(lang, 'colUnitPrice')}</th>
                <th style={{ width: 126, textAlign: 'right' }}>{t(lang, 'colTotal')}</th>
                <th style={{ width: 40 }} />
              </tr>
            </thead>
            <tbody>
              {hardware.map((h) => (
                <tr key={h.id}>
                  <td>
                    <input
                      className="cell-input"
                      value={h.name}
                      onChange={(e) => updateHardware(h.id, { name: e.target.value })}
                    />
                  </td>
                  <td>
                    <select
                      className="cell-select"
                      value={h.category}
                      onChange={(e) =>
                        updateHardware(h.id, { category: e.target.value as HardwareCategory })
                      }
                    >
                      {(Object.keys(HARDWARE_CAT_LABELS) as HardwareCategory[]).map((cat) => (
                        <option key={cat} value={cat}>
                          {HARDWARE_CAT_LABELS[cat][lang]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <NumberInput
                      className="cell-input input-mono"
                      min={0}
                      max={100000}
                      value={h.qty}
                      onChange={(v) => updateHardware(h.id, { qty: v })}
                    />
                  </td>
                  <td>
                    <input
                      className="cell-input"
                      value={h.unit}
                      onChange={(e) => updateHardware(h.id, { unit: e.target.value })}
                    />
                  </td>
                  <td>
                    <NumberInput
                      className="cell-input input-mono"
                      min={0}
                      value={h.unitPrice}
                      onChange={(v) => updateHardware(h.id, { unitPrice: v })}
                    />
                  </td>
                  <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>
                    {fmtMoney(h.qty * h.unitPrice)}
                  </td>
                  <td>
                    <button
                      className="btn-danger-ghost"
                      onClick={() => deleteHardware(h.id)}
                      title={t(lang, 'delete')}
                      aria-label={`${t(lang, 'delete')} ${h.name}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
