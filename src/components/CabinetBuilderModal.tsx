import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Box, X, Sparkles, Plus, Rotate3d } from 'lucide-react';
import { HardwareItem, LanguageCode, MaterialSheet, PartItem } from '../types';
import {
  CabinetError,
  CabinetSpec,
  CabinetType,
  generateCabinetModule,
  resolveCabinetSize,
} from '../engine/cabinetGenerator';
import { DictKey, t } from '../utils/i18n';
import { formatDim, formatDimPair, mmToUnit, UnitSystem, unitSuffix } from '../utils/units';
import { DimInput } from './DimInput';
import { NumberInput } from './NumberInput';

interface CabinetBuilderModalProps {
  materials: MaterialSheet[];
  lang: LanguageCode;
  unit: UnitSystem;
  onClose: () => void;
  onAddModule: (parts: PartItem[], hardware: HardwareItem[]) => void;
}

const CABINET_PRESETS: Record<
  CabinetType,
  { name: string; w: number; h: number; d: number; shelves: number; drawers: number; doors: number }
> = {
  'base-cabinet': { name: 'Kitchen Base Unit', w: 600, h: 720, d: 560, shelves: 1, drawers: 0, doors: 1 },
  'wall-cabinet': { name: 'Wall Hanging Cabinet', w: 800, h: 900, d: 320, shelves: 2, drawers: 0, doors: 2 },
  'drawer-unit': { name: 'Drawer Chest / Bank', w: 800, h: 820, d: 500, shelves: 0, drawers: 4, doors: 0 },
  wardrobe: { name: 'Tall Hinged Wardrobe', w: 1000, h: 2200, d: 580, shelves: 4, drawers: 0, doors: 2 },
  desk: { name: 'Executive / Office Desk', w: 1400, h: 750, d: 700, shelves: 0, drawers: 0, doors: 0 },
};

const ERROR_TEXT: Record<CabinetError, DictKey> = {
  'drawer-depth': 'errDrawerDepth',
  'drawer-height': 'errDrawerHeight',
};

interface Box3D {
  cx: number;
  cy: number;
  cz: number;
  sx: number;
  sy: number;
  sz: number;
  color: string;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

function rotatePoint(p: Vec3, yawDeg: number, pitchDeg: number): Vec3 {
  const yaw = (yawDeg * Math.PI) / 180;
  const pitch = (pitchDeg * Math.PI) / 180;
  const x1 = p.x * Math.cos(yaw) + p.z * Math.sin(yaw);
  const z1 = -p.x * Math.sin(yaw) + p.z * Math.cos(yaw);
  const y2 = p.y * Math.cos(pitch) - z1 * Math.sin(pitch);
  const z2 = p.y * Math.sin(pitch) + z1 * Math.cos(pitch);
  return { x: x1, y: y2, z: z2 };
}

function shadeHex(hex: string, factor: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(0, 2), 16) * factor)));
  const g = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(2, 4), 16) * factor)));
  const b = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(4, 6), 16) * factor)));
  return `rgb(${r}, ${g}, ${b})`;
}

function buildFaces(boxes: Box3D[], yaw: number, pitch: number, scale: number, cx = 200, cy = 155) {
  const faces: Array<{ points: string; depth: number; fill: string; stroke: string }> = [];
  const faceDefs: Array<{ idx: [number, number, number, number]; shade: number }> = [
    { idx: [4, 5, 6, 7], shade: 1.05 },
    { idx: [0, 1, 2, 3], shade: 0.62 },
    { idx: [3, 2, 6, 7], shade: 1.15 },
    { idx: [0, 1, 5, 4], shade: 0.55 },
    { idx: [1, 2, 6, 5], shade: 0.85 },
    { idx: [0, 3, 7, 4], shade: 0.72 },
  ];

  for (const box of boxes) {
    const hx = box.sx / 2;
    const hy = box.sy / 2;
    const hz = box.sz / 2;
    const verts: Vec3[] = [
      { x: box.cx - hx, y: box.cy - hy, z: box.cz - hz },
      { x: box.cx + hx, y: box.cy - hy, z: box.cz - hz },
      { x: box.cx + hx, y: box.cy + hy, z: box.cz - hz },
      { x: box.cx - hx, y: box.cy + hy, z: box.cz - hz },
      { x: box.cx - hx, y: box.cy - hy, z: box.cz + hz },
      { x: box.cx + hx, y: box.cy - hy, z: box.cz + hz },
      { x: box.cx + hx, y: box.cy + hy, z: box.cz + hz },
      { x: box.cx - hx, y: box.cy + hy, z: box.cz + hz },
    ].map((v) => rotatePoint(v, yaw, pitch));

    for (const fd of faceDefs) {
      const pts = fd.idx.map((i) => verts[i]);
      const depth = (pts[0].z + pts[1].z + pts[2].z + pts[3].z) / 4;
      const projected = pts.map((v) => {
        const persp = 900 / (900 - v.z * scale * 0.45);
        return `${(cx + v.x * scale * persp).toFixed(1)},${(cy - v.y * scale * persp).toFixed(1)}`;
      });
      faces.push({
        points: projected.join(' '),
        depth,
        fill: shadeHex(box.color, fd.shade),
        stroke: 'rgba(9,9,11,0.55)',
      });
    }
  }
  return faces.sort((a, b) => a.depth - b.depth);
}

export const CabinetBuilderModal: React.FC<CabinetBuilderModalProps> = ({
  materials,
  lang,
  unit,
  onClose,
  onAddModule,
}) => {
  const defaultCorpus = materials[0]?.id ?? '';
  const defaultFacade = materials[1]?.id ?? defaultCorpus;
  const defaultBack = materials.find((m) => m.thickness <= 6)?.id ?? '';

  const [spec, setSpec] = useState<CabinetSpec>({
    type: 'base-cabinet',
    label: 'Base Unit 600',
    width: 600,
    height: 720,
    depth: 560,
    shelves: 1,
    drawers: 0,
    doors: 1,
    corpusMaterialId: defaultCorpus,
    facadeMaterialId: defaultFacade,
    backMaterialId: defaultBack,
  });

  const [yaw, setYaw] = useState(-32);
  const [pitch, setPitch] = useState(18);
  const [dragging, setDragging] = useState(false);
  const [dragOrigin, setDragOrigin] = useState({ x: 0, y: 0, yaw: -32, pitch: 18 });
  const modalRef = useRef<HTMLDivElement | null>(null);
  const backdropDownRef = useRef(false);
  // App передаёт новую функцию при каждой перерисовке, а фокус ставим только при открытии
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const prevFocus = document.activeElement as HTMLElement | null;
    modalRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      prevFocus?.focus?.();
    };
  }, []);

  const handleTypeChange = (type: CabinetType) => {
    const p = CABINET_PRESETS[type];
    setSpec((prev) => ({
      ...prev,
      type,
      label: p.name,
      width: p.w,
      height: p.h,
      depth: p.d,
      shelves: p.shelves,
      drawers: p.drawers,
      doors: p.doors,
    }));
  };

  const preview = useMemo(() => generateCabinetModule(spec, materials), [spec, materials]);
  const size = useMemo(() => resolveCabinetSize(spec), [spec]);
  const totalPartsCount = preview.parts.reduce((s, p) => s + p.qty, 0);

  const corpusMat = materials.find((m) => m.id === spec.corpusMaterialId);
  const facadeMat = materials.find((m) => m.id === spec.facadeMaterialId);
  const cColor = corpusMat?.color ?? '#d4a373';
  const fColor = facadeMat?.color ?? '#e2e8f0';

  const faces3d = useMemo(() => {
    const { W, H, D, doors } = size;
    const T = corpusMat?.thickness ?? 16;
    const boxes: Box3D[] = [];

    if (spec.type === 'desk') {
      boxes.push({ cx: 0, cy: H / 2 - T / 2, cz: 0, sx: W, sy: T * 1.4, sz: D, color: fColor });
      boxes.push({ cx: -W / 2 + T / 2, cy: -T / 2, cz: 0, sx: T, sy: H - T, sz: D - 20, color: cColor });
      boxes.push({ cx: W / 2 - T / 2, cy: -T / 2, cz: 0, sx: T, sy: H - T, sz: D - 20, color: cColor });
      boxes.push({ cx: 0, cy: H * 0.16, cz: -D * 0.25, sx: W - 2 * T, sy: H * 0.42, sz: T, color: cColor });
    } else {
      boxes.push({ cx: -W / 2 + T / 2, cy: 0, cz: 0, sx: T, sy: H, sz: D, color: cColor });
      boxes.push({ cx: W / 2 - T / 2, cy: 0, cz: 0, sx: T, sy: H, sz: D, color: cColor });
      boxes.push({ cx: 0, cy: -H / 2 + T / 2, cz: 0, sx: W - 2 * T, sy: T, sz: D, color: cColor });
      if (spec.type === 'base-cabinet') {
        for (const cz of [D / 2 - 50, -D / 2 + 50]) {
          boxes.push({ cx: 0, cy: H / 2 - T / 2, cz, sx: W - 2 * T, sy: T, sz: 100, color: cColor });
        }
      } else {
        boxes.push({ cx: 0, cy: H / 2 - T / 2, cz: 0, sx: W - 2 * T, sy: T, sz: D, color: cColor });
      }
      if (spec.backMaterialId) {
        boxes.push({ cx: 0, cy: 0, cz: -D / 2 + 4, sx: W - 8, sy: H - 8, sz: 6, color: '#cbd5e1' });
      }
      for (let i = 0; i < spec.shelves; i++) {
        const y = -H / 2 + ((i + 1) / (spec.shelves + 1)) * H;
        boxes.push({ cx: 0, cy: y, cz: -10, sx: W - 2 * T - 2, sy: T, sz: D - 30, color: cColor });
      }
      if (spec.drawers > 0) {
        const dh = (H - 8) / spec.drawers;
        for (let i = 0; i < spec.drawers; i++) {
          const y = -H / 2 + dh / 2 + i * dh + 4;
          boxes.push({ cx: 0, cy: y, cz: D / 2 + T / 2 + 2, sx: W - 6, sy: dh - 6, sz: T, color: fColor });
          boxes.push({ cx: 0, cy: y, cz: D / 2 + T + 12, sx: Math.min(180, W * 0.28), sy: 14, sz: 12, color: '#27272a' });
        }
      } else if (doors > 0) {
        const dw = (W - 6 * doors) / doors;
        for (let i = 0; i < doors; i++) {
          const x = doors === 1 ? 0 : i === 0 ? -W / 4 : W / 4;
          boxes.push({ cx: x, cy: 0, cz: D / 2 + T / 2 + 2, sx: dw, sy: H - 6, sz: T, color: fColor });
          const hx = doors === 1 ? W / 2 - 48 : i === 0 ? -36 : 36;
          boxes.push({ cx: hx, cy: 0, cz: D / 2 + T + 12, sx: 14, sy: Math.min(180, H * 0.22), sz: 12, color: '#27272a' });
        }
      }
    }

    const maxDim = Math.max(W, H, D, 600);
    return buildFaces(boxes, yaw, pitch, 195 / maxDim);
  }, [spec, size, corpusMat, cColor, fColor, yaw, pitch]);

  return (
    <div
      className="modal-backdrop"
      onPointerDown={(e) => {
        backdropDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (backdropDownRef.current && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={t(lang, 'builderTitle')}
        className="modal-box"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: 940, outline: 'none' }}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
            <div className="brand-icon" style={{ width: 34, height: 34 }}>
              <Box size={18} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 800 }}>{t(lang, 'builderTitle')}</h3>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t(lang, 'builderSub')}</div>
            </div>
          </div>
          <button
            className="btn-danger-ghost"
            onClick={onClose}
            title={t(lang, 'cancel')}
            aria-label={t(lang, 'cancel')}
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="grid-2" style={{ alignItems: 'start', gap: 20 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="form-field">
                <label className="form-label" htmlFor="cab-type">{t(lang, 'cabType')}</label>
                <select
                  id="cab-type"
                  className="select"
                  value={spec.type}
                  onChange={(e) => handleTypeChange(e.target.value as CabinetType)}
                >
                  {(Object.keys(CABINET_PRESETS) as CabinetType[]).map((k) => (
                    <option key={k} value={k}>
                      {CABINET_PRESETS[k].name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="cab-label">{t(lang, 'cabLabel')}</label>
                <input
                  id="cab-label"
                  className="input"
                  value={spec.label}
                  onChange={(e) => setSpec({ ...spec, label: e.target.value })}
                />
              </div>

              <div className="grid-3">
                <div className="form-field">
                  <label className="form-label">{t(lang, 'cabWidth').replace('(mm)', `(${unitSuffix(unit)})`)}</label>
                  <DimInput
                    className="input input-mono"
                    unit={unit}
                    minMm={250}
                    maxMm={2600}
                    integerMm
                    mm={spec.width}
                    onChangeMm={(v) => setSpec({ ...spec, width: v })}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">{t(lang, 'cabHeight').replace('(mm)', `(${unitSuffix(unit)})`)}</label>
                  <DimInput
                    className="input input-mono"
                    unit={unit}
                    minMm={250}
                    maxMm={2600}
                    integerMm
                    mm={spec.height}
                    onChangeMm={(v) => setSpec({ ...spec, height: v })}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">{t(lang, 'cabDepth').replace('(mm)', `(${unitSuffix(unit)})`)}</label>
                  <DimInput
                    className="input input-mono"
                    unit={unit}
                    minMm={220}
                    maxMm={1000}
                    integerMm
                    mm={spec.depth}
                    onChangeMm={(v) => setSpec({ ...spec, depth: v })}
                  />
                </div>
              </div>

              {spec.type !== 'desk' && (
                <div className="grid-3">
                  <div className="form-field">
                    <label className="form-label">{t(lang, 'cabShelves')}</label>
                    <NumberInput
                      className="input input-mono"
                      min={0}
                      max={10}
                      integer
                      value={spec.shelves}
                      onChange={(v) => setSpec({ ...spec, shelves: v })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">{t(lang, 'cabDrawers')}</label>
                    <NumberInput
                      className="input input-mono"
                      min={0}
                      max={8}
                      integer
                      value={spec.drawers}
                      onChange={(v) =>
                        setSpec({ ...spec, drawers: v, doors: v > 0 ? 0 : spec.doors })
                      }
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">{t(lang, 'cabDoors')}</label>
                    <select
                      className="select"
                      value={spec.doors}
                      disabled={spec.type === 'drawer-unit'}
                      onChange={(e) => {
                        const doors = Number(e.target.value);
                        setSpec({ ...spec, doors, drawers: doors > 0 ? 0 : spec.drawers });
                      }}
                    >
                      <option value={0}>{t(lang, 'cabNoDoors')}</option>
                      <option value={1}>1</option>
                      <option value={2}>2</option>
                    </select>
                  </div>
                </div>
              )}

              {spec.type !== 'desk' && spec.type !== 'drawer-unit' && (
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{t(lang, 'drawersOrDoors')}</div>
              )}

              <div className="form-field">
                <label className="form-label">{t(lang, 'cabCarcass')}</label>
                <select
                  className="select"
                  value={spec.corpusMaterialId}
                  onChange={(e) => setSpec({ ...spec, corpusMaterialId: e.target.value })}
                >
                  {materials.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({formatDim(m.thickness, unit, lang)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid-2" style={{ gap: 10 }}>
                <div className="form-field">
                  <label className="form-label">{t(lang, 'cabFronts')}</label>
                  <select
                    className="select"
                    value={spec.facadeMaterialId}
                    onChange={(e) => setSpec({ ...spec, facadeMaterialId: e.target.value })}
                  >
                    {materials.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="form-field">
                  <label className="form-label">{t(lang, 'cabBack')}</label>
                  <select
                    className="select"
                    value={spec.backMaterialId}
                    onChange={(e) => setSpec({ ...spec, backMaterialId: e.target.value })}
                  >
                    <option value="">{t(lang, 'cabNoBack')}</option>
                    {materials.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({formatDim(m.thickness, unit, lang)})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div
                style={{
                  background: '#07090d',
                  backgroundImage: 'radial-gradient(rgba(245,158,11,0.12) 1px, transparent 1px)',
                  backgroundSize: '18px 18px',
                  border: '1px solid rgba(255,255,255,0.1)',
                  borderRadius: 12,
                  position: 'relative',
                  cursor: dragging ? 'grabbing' : 'grab',
                  userSelect: 'none',
                  touchAction: 'none',
                  overflow: 'hidden',
                }}
                onPointerDown={(e) => {
                  setDragging(true);
                  setDragOrigin({ x: e.clientX, y: e.clientY, yaw, pitch });
                  e.currentTarget.setPointerCapture(e.pointerId);
                }}
                onPointerMove={(e) => {
                  if (!dragging) return;
                  setYaw(dragOrigin.yaw + (e.clientX - dragOrigin.x) * 0.6);
                  setPitch(Math.max(-65, Math.min(65, dragOrigin.pitch + (e.clientY - dragOrigin.y) * 0.45)));
                }}
                onPointerUp={() => setDragging(false)}
                onPointerCancel={() => setDragging(false)}
              >
                <div
                  className="mono"
                  style={{
                    position: 'absolute',
                    top: 10,
                    left: 12,
                    fontSize: 10.5,
                    color: '#a1a1aa',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                    background: 'rgba(9,9,11,0.75)',
                    padding: '3px 8px',
                    borderRadius: 6,
                    border: '1px solid rgba(255,255,255,0.08)',
                  }}
                >
                  <Rotate3d size={13} color="#f59e0b" />
                  3D Orbit · {[size.W, size.H, size.D].map((v) => mmToUnit(v, unit)).join('×')} {unitSuffix(unit)}
                </div>

                <div
                  style={{ position: 'absolute', bottom: 10, right: 10, display: 'flex', gap: 4 }}
                  onPointerDown={(e) => e.stopPropagation()}
                >
                  {[
                    { label: 'Iso', y: -32, p: 18 },
                    { label: 'Front', y: 0, p: 4 },
                    { label: '3/4', y: 42, p: 22 },
                    { label: 'Rear', y: 148, p: 18 },
                  ].map((cam) => (
                    <button
                      key={cam.label}
                      className="cad-hud-btn"
                      style={{ background: 'rgba(17,17,22,0.85)', borderColor: 'rgba(255,255,255,0.1)' }}
                      onClick={() => {
                        setYaw(cam.y);
                        setPitch(cam.p);
                      }}
                    >
                      {cam.label}
                    </button>
                  ))}
                </div>

                <svg viewBox="0 0 400 310" style={{ width: '100%', height: 265, display: 'block' }}>
                  {faces3d.map((f, i) => (
                    <polygon
                      key={i}
                      points={f.points}
                      fill={f.fill}
                      stroke={f.stroke}
                      strokeWidth={1}
                      strokeLinejoin="round"
                    />
                  ))}
                </svg>
              </div>

              <div
                style={{
                  border: '1px solid var(--border)',
                  borderRadius: 10,
                  padding: 12,
                  maxHeight: 190,
                  overflowY: 'auto',
                  background: 'var(--bg-elevated)',
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6, color: 'var(--text-main)' }}>
                  <Sparkles size={13} color="var(--accent)" style={{ verticalAlign: 'middle', marginRight: 5 }} />
                  Generated BOM: {totalPartsCount} {t(lang, 'parts')} ({preview.parts.length} lines) +{' '}
                  {preview.hardware.length} hardware
                </div>
                <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.65 }}>
                  {preview.parts.map((p) => (
                    <li key={p.id}>
                      <b style={{ color: 'var(--text-main)' }}>{p.name}</b> —{' '}
                      <span className="mono">
                        {formatDimPair(p.width, p.height, unit, lang)} × {p.qty}
                      </span>
                    </li>
                  ))}
                  {preview.hardware.map((h) => (
                    <li key={h.id} style={{ color: 'var(--emerald-text)' }}>
                      + {h.name}: {h.qty} {h.unit}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>

        {(preview.errors.length > 0 || preview.warnings.length > 0) && (
          <div
            role="alert"
            style={{
              padding: '10px 20px',
              fontSize: 12.5,
              fontWeight: 600,
              color: preview.errors.length > 0 ? 'var(--rose-text)' : 'var(--accent-text)',
              background: preview.errors.length > 0 ? 'var(--rose-soft)' : 'var(--accent-soft)',
            }}
          >
            {preview.errors.map((err) => (
              <div key={err}>{t(lang, ERROR_TEXT[err]).replace(/(\d+) mm/, (_, mm) => formatDim(Number(mm), unit, lang))}</div>
            ))}
            {preview.warnings.length > 0 && <div>{t(lang, 'warnNoDrawerBottom')}</div>}
          </div>
        )}

        <div className="modal-footer">
          <button className="btn" onClick={onClose}>
            {t(lang, 'cancel')}
          </button>
          <button
            className="btn btn-primary"
            disabled={preview.errors.length > 0}
            onClick={() => {
              onAddModule(preview.parts, preview.hardware);
              onClose();
            }}
          >
            <Plus size={15} /> {t(lang, 'addModuleBtn')} ({totalPartsCount})
          </button>
        </div>
      </div>
    </div>
  );
};
