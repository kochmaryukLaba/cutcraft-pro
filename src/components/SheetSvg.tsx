import React from 'react';
import { MaterialSheet, PlacedPart, SheetLayout } from '../types';
import { MM_PER_INCH, mmToUnit, UnitSystem } from '../utils/units';

interface SheetSvgProps {
  sheet: SheetLayout;
  material: MaterialSheet;
  selectedUid?: string | null;
  onSelectPart?: (part: PlacedPart | null) => void;
  showRemnants?: boolean;
  showEdges?: boolean;
  showGrid?: boolean;
  showCuts?: boolean;
  printMode?: boolean;
  remnantLabel?: string;
  unit?: UnitSystem;
}

/** Деления через 500 мм или 24"; последнее всегда на краю, слишком близкое к нему убираем. */
function rulerTicks(size: number, unit: UnitSystem, minGap: number): number[] {
  const step = unit === 'in' ? 24 * MM_PER_INCH : 500;
  const ticks: number[] = [];
  for (let i = 0; i * step < size - minGap; i++) ticks.push(i * step);
  return [...ticks, size];
}

export const SheetSvg: React.FC<SheetSvgProps> = ({
  sheet,
  material,
  selectedUid,
  onSelectPart,
  showRemnants = true,
  showEdges = true,
  showGrid = false,
  showCuts = false,
  printMode = false,
  remnantLabel = 'OFFCUT',
  unit = 'mm',
}) => {
  const fmtTick = (mm: number) => (unit === 'in' ? `${mmToUnit(mm, 'in')}"` : String(mm));
  const fmtDim = (w: number, h: number) =>
    unit === 'in' ? `${mmToUnit(w, 'in')}"×${mmToUnit(h, 'in')}"` : `${w}×${h}`;
  const padT = 82;
  const padR = 44;
  const padB = 44;
  const vbH = sheet.height + padT + padB;
  const uidPrefix = `${sheet.materialId}-${sheet.sheetIndex}-${printMode ? 'p' : 's'}`;
  const wastePatternId = `waste-${uidPrefix}`;
  const remPatternId = `rem-${uidPrefix}`;
  const grainHId = `grain-h-${uidPrefix}`;
  const grainVId = `grain-v-${uidPrefix}`;

  const xTicks = rulerTicks(sheet.width, unit, 130);
  const yTicks = rulerTicks(sheet.height, unit, 40);
  // Поле слева под самую длинную подпись: шрифт 26 моноширинный, знак занимает 0.6
  const padL = Math.max(86, 44 + Math.max(...yTicks.map((y) => fmtTick(y).length)) * 26 * 0.6);
  const vbW = sheet.width + padL + padR;

  return (
    <svg
      viewBox={`0 0 ${vbW} ${vbH}`}
      style={{
        width: '100%',
        height: 'auto',
        display: 'block',
        userSelect: 'none',
      }}
    >
      <defs>
        <pattern
          id={wastePatternId}
          width="32"
          height="32"
          patternTransform="rotate(45 0 0)"
          patternUnits="userSpaceOnUse"
        >
          <line
            x1="0"
            y1="0"
            x2="0"
            y2="32"
            stroke={printMode ? '#d4d4d8' : '#27272a'}
            strokeWidth="3"
          />
        </pattern>
        <pattern
          id={remPatternId}
          width="26"
          height="26"
          patternTransform="rotate(-45 0 0)"
          patternUnits="userSpaceOnUse"
        >
          <line
            x1="0"
            y1="0"
            x2="0"
            y2="26"
            stroke="#10b981"
            strokeOpacity={printMode ? '0.45' : '0.28'}
            strokeWidth="3"
          />
        </pattern>
        <pattern id={grainHId} width="120" height="36" patternUnits="userSpaceOnUse">
          <line x1="0" y1="12" x2="120" y2="12" stroke="#ffffff" strokeOpacity="0.06" strokeWidth="2" />
          <line x1="0" y1="28" x2="120" y2="28" stroke="#ffffff" strokeOpacity="0.04" strokeWidth="1.5" />
        </pattern>
        <pattern id={grainVId} width="36" height="120" patternUnits="userSpaceOnUse">
          <line x1="12" y1="0" x2="12" y2="120" stroke="#ffffff" strokeOpacity="0.06" strokeWidth="2" />
          <line x1="28" y1="0" x2="28" y2="120" stroke="#ffffff" strokeOpacity="0.04" strokeWidth="1.5" />
        </pattern>
      </defs>

      <g transform={`translate(${padL}, ${padT})`}>
        {/* Верхняя инженерная линейка (X) */}
        <line
          x1={0}
          y1={-22}
          x2={sheet.width}
          y2={-22}
          stroke={printMode ? '#52525b' : '#3f3f46'}
          strokeWidth={2.5}
        />
        {xTicks.map((x) => (
          <g key={`xt-${x}`}>
            <line
              x1={x}
              y1={-22}
              x2={x}
              y2={-10}
              stroke={printMode ? '#52525b' : '#71717a'}
              strokeWidth={2.5}
            />
            <text
              x={x}
              y={-32}
              textAnchor={x === 0 ? 'start' : x === sheet.width ? 'end' : 'middle'}
              fill={printMode ? '#18181b' : '#a1a1aa'}
              fontSize={28}
              fontFamily="JetBrains Mono, monospace"
              fontWeight={600}
            >
              {fmtTick(x)}
            </text>
          </g>
        ))}

        {/* Левая инженерная линейка (Y) */}
        <line
          x1={-22}
          y1={0}
          x2={-22}
          y2={sheet.height}
          stroke={printMode ? '#52525b' : '#3f3f46'}
          strokeWidth={2.5}
        />
        {yTicks.map((y) => (
          <g key={`yt-${y}`}>
            <line
              x1={-22}
              y1={y}
              x2={-10}
              y2={y}
              stroke={printMode ? '#52525b' : '#71717a'}
              strokeWidth={2.5}
            />
            <text
              x={-30}
              y={y + 8}
              textAnchor="end"
              fill={printMode ? '#18181b' : '#a1a1aa'}
              fontSize={26}
              fontFamily="JetBrains Mono, monospace"
              fontWeight={600}
            >
              {fmtTick(y)}
            </text>
          </g>
        ))}

        {/* Основа листа (отход) */}
        <rect
          x={0}
          y={0}
          width={sheet.width}
          height={sheet.height}
          fill={printMode ? '#fafafa' : '#121216'}
          stroke={printMode ? '#18181b' : '#52525b'}
          strokeWidth={4}
        />
        <rect
          x={0}
          y={0}
          width={sheet.width}
          height={sheet.height}
          fill={`url(#${wastePatternId})`}
        />

        {/* Опиловка (trim) */}
        {sheet.trim > 0 && (
          <rect
            x={sheet.trim}
            y={sheet.trim}
            width={sheet.width - sheet.trim * 2}
            height={sheet.height - sheet.trim * 2}
            fill="none"
            stroke={printMode ? '#a1a1aa' : '#3f3f46'}
            strokeWidth={2}
            strokeDasharray="16 10"
          />
        )}

        {/* Внутренняя координатная сетка (250 мм) */}
        {showGrid && !printMode && (
          <g opacity={0.28}>
            {Array.from({ length: Math.floor(sheet.width / 250) }).map((_, i) => (
              <line
                key={`gx-${i}`}
                x1={(i + 1) * 250}
                y1={0}
                x2={(i + 1) * 250}
                y2={sheet.height}
                stroke="#38bdf8"
                strokeWidth={1.5}
                strokeDasharray="6 8"
              />
            ))}
            {Array.from({ length: Math.floor(sheet.height / 250) }).map((_, i) => (
              <line
                key={`gy-${i}`}
                x1={0}
                y1={(i + 1) * 250}
                x2={sheet.width}
                y2={(i + 1) * 250}
                stroke="#38bdf8"
                strokeWidth={1.5}
                strokeDasharray="6 8"
              />
            ))}
          </g>
        )}

        {/* Деловые остатки */}
        {showRemnants &&
          sheet.remnants.map((rem, idx) => (
            <g key={`rem-${idx}`}>
              <rect
                x={rem.x}
                y={rem.y}
                width={rem.width}
                height={rem.height}
                fill={printMode ? '#ecfdf5' : 'rgba(16, 185, 129, 0.1)'}
                stroke="#10b981"
                strokeWidth={3}
                strokeDasharray="14 8"
              />
              <rect
                x={rem.x}
                y={rem.y}
                width={rem.width}
                height={rem.height}
                fill={`url(#${remPatternId})`}
              />
              {rem.width >= 320 && rem.height >= 160 && (
                <text
                  x={rem.x + rem.width / 2}
                  y={rem.y + rem.height / 2}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill={printMode ? '#047857' : '#34d399'}
                  fontSize={30}
                  fontFamily="JetBrains Mono, monospace"
                  fontWeight={700}
                >
                  {remnantLabel} {fmtDim(rem.width, rem.height)}
                </text>
              )}
            </g>
          ))}

        {/* Детали в инженерном CAD-стиле */}
        {sheet.parts.map((part) => {
          const isSelected = selectedUid === part.uid;
          const minDim = Math.min(part.width, part.height);
          const fontSize = Math.max(24, Math.min(42, minDim * 0.15));
          const showName = part.width >= 260 && part.height >= 145;
          const showDims = part.width >= 165 && part.height >= 85;
          const showBadge = part.width >= 115 && part.height >= 70;

          const edgeStroke = (type: string) =>
            type === 'pvc20' ? '#f59e0b' : type === 'pvc04' ? '#38bdf8' : null;
          const edgeWidth = (type: string) => (type === 'pvc20' ? 12 : 7);

          return (
            <g
              key={part.uid}
              onClick={(e) => {
                e.stopPropagation();
                onSelectPart?.(isSelected ? null : part);
              }}
              style={{ cursor: onSelectPart ? 'pointer' : 'default' }}
            >
              {/* Тело детали */}
              <rect
                x={part.x}
                y={part.y}
                width={part.width}
                height={part.height}
                fill={
                  printMode
                    ? '#ffffff'
                    : isSelected
                      ? 'rgba(245, 158, 11, 0.22)'
                      : '#1c1e26'
                }
                stroke={
                  printMode
                    ? '#18181b'
                    : isSelected
                      ? '#fbbf24'
                      : 'rgba(228, 228, 231, 0.38)'
                }
                strokeWidth={isSelected ? 8 : 3}
              />

              {/* Лёгкий оттенок материала плиты */}
              {!printMode && !isSelected && (
                <rect
                  x={part.x + 2}
                  y={part.y + 2}
                  width={Math.max(0, part.width - 4)}
                  height={Math.max(0, part.height - 4)}
                  fill={material.color}
                  fillOpacity={0.14}
                />
              )}

              {/* Текстура волокон */}
              {!printMode && material.hasGrain && (
                <rect
                  x={part.x}
                  y={part.y}
                  width={part.width}
                  height={part.height}
                  fill={`url(#${part.rotated ? grainVId : grainHId})`}
                />
              )}

              {/* Кромка по 4 сторонам */}
              {showEdges && (
                <>
                  {edgeStroke(part.edges.top) && (
                    <line
                      x1={part.x + 4}
                      y1={part.y + 6}
                      x2={part.x + part.width - 4}
                      y2={part.y + 6}
                      stroke={edgeStroke(part.edges.top)!}
                      strokeWidth={edgeWidth(part.edges.top)}
                    />
                  )}
                  {edgeStroke(part.edges.bottom) && (
                    <line
                      x1={part.x + 4}
                      y1={part.y + part.height - 6}
                      x2={part.x + part.width - 4}
                      y2={part.y + part.height - 6}
                      stroke={edgeStroke(part.edges.bottom)!}
                      strokeWidth={edgeWidth(part.edges.bottom)}
                    />
                  )}
                  {edgeStroke(part.edges.left) && (
                    <line
                      x1={part.x + 6}
                      y1={part.y + 4}
                      x2={part.x + 6}
                      y2={part.y + part.height - 4}
                      stroke={edgeStroke(part.edges.left)!}
                      strokeWidth={edgeWidth(part.edges.left)}
                    />
                  )}
                  {edgeStroke(part.edges.right) && (
                    <line
                      x1={part.x + part.width - 6}
                      y1={part.y + 4}
                      x2={part.x + part.width - 6}
                      y2={part.y + part.height - 4}
                      stroke={edgeStroke(part.edges.right)!}
                      strokeWidth={edgeWidth(part.edges.right)}
                    />
                  )}
                </>
              )}

              {/* Угловой номер детали */}
              {showBadge && (
                <g>
                  <rect
                    x={part.x + 14}
                    y={part.y + 14}
                    width={64}
                    height={36}
                    rx={6}
                    fill={
                      isSelected
                        ? '#f59e0b'
                        : printMode
                          ? '#18181b'
                          : 'rgba(9, 9, 11, 0.78)'
                    }
                    stroke={isSelected ? 'none' : 'rgba(255,255,255,0.16)'}
                    strokeWidth={2}
                  />
                  <text
                    x={part.x + 46}
                    y={part.y + 33}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={isSelected ? '#09090b' : '#f4f4f5'}
                    fontSize={21}
                    fontFamily="JetBrains Mono, monospace"
                    fontWeight={700}
                  >
                    #{part.labelIndex}
                  </text>
                </g>
              )}

              {/* Размеры детали */}
              {showDims && (
                <text
                  x={part.x + part.width / 2}
                  y={part.y + part.height / 2 + (showName ? -fontSize * 0.42 : 0)}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill={printMode ? '#0f172a' : isSelected ? '#fef3c7' : '#f4f4f5'}
                  fontSize={fontSize}
                  fontFamily="JetBrains Mono, monospace"
                  fontWeight={700}
                >
                  {fmtDim(part.width, part.height)}
                  {part.rotated ? ' ↻' : ''}
                </text>
              )}

              {/* Имя детали */}
              {showName && (
                <text
                  x={part.x + part.width / 2}
                  y={part.y + part.height / 2 + fontSize * 0.65}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill={printMode ? '#52525b' : isSelected ? '#fde68a' : '#a1a1aa'}
                  fontSize={Math.max(20, fontSize * 0.68)}
                  fontFamily="Plus Jakarta Sans, sans-serif"
                  fontWeight={600}
                >
                  {part.name.length > 22 ? `${part.name.slice(0, 21)}…` : part.name}
                </text>
              )}
            </g>
          );
        })}

        {/* Сквозные линии реза (форматный станок) */}
        {showCuts && sheet.cutLines && sheet.cutLines.length > 0 && (
          <g style={{ pointerEvents: 'none' }}>
            {sheet.cutLines.map((c) => {
              const len = Math.hypot(c.x2 - c.x1, c.y2 - c.y1);
              const bx = c.orientation === 'V' ? c.x1 : c.x1 + Math.min(len * 0.25, 110);
              const by = c.orientation === 'V' ? c.y1 + Math.min(len * 0.25, 110) : c.y1;
              return (
                <g key={`cut-${c.order}`}>
                  <line
                    x1={c.x1}
                    y1={c.y1}
                    x2={c.x2}
                    y2={c.y2}
                    stroke={printMode ? '#e11d48' : '#fb7185'}
                    strokeWidth={printMode ? 3.5 : 4}
                    strokeDasharray="18 10"
                    strokeOpacity={0.92}
                  />
                  {len >= 120 && (
                    <g>
                      <circle
                        cx={bx}
                        cy={by}
                        r={18}
                        fill="#e11d48"
                        stroke={printMode ? '#ffffff' : '#09090b'}
                        strokeWidth={3}
                      />
                      <text
                        x={bx}
                        y={by + 1}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill="#ffffff"
                        fontSize={20}
                        fontFamily="JetBrains Mono, monospace"
                        fontWeight={800}
                      >
                        {c.order}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </g>
        )}
      </g>
    </svg>
  );
};
