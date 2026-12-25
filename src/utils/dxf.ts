import { MaterialSheet, PackingSummary, SheetLayout } from '../types';
import { sanitizeFilename } from './security';

export type UnitSystem = 'mm' | 'in';

const MM_PER_INCH = 25.4;

function scaleCoord(mm: number, unit: UnitSystem): string {
  const val = unit === 'in' ? mm / MM_PER_INCH : mm;
  return (Math.round(val * 1000) / 1000).toString();
}

function sanitizeDxfText(raw: string): string {
  // DXF R12 не любит переводы строк и спецсимволы
  return raw.replace(/[\r\n]+/g, ' ').replace(/[^\x20-\x7e]/g, '').slice(0, 64) || 'PART';
}

function dxfRect(
  layer: string,
  x: number,
  y: number,
  w: number,
  h: number,
  sheetH: number,
  unit: UnitSystem,
  offsetX = 0
): string[] {
  // Переворачиваем Y для стандартной CAD-системы координат (0,0 в левом нижнем углу)
  const x1 = scaleCoord(x + offsetX, unit);
  const x2 = scaleCoord(x + w + offsetX, unit);
  const y1 = scaleCoord(sheetH - (y + h), unit);
  const y2 = scaleCoord(sheetH - y, unit);

  return [
    '0', 'POLYLINE',
    '8', layer,
    '66', '1', // далее идут вершины
    '70', '1', // closed polyline
    '10', '0', '20', '0', '30', '0',
    ...[
      [x1, y1],
      [x2, y1],
      [x2, y2],
      [x1, y2],
    ].flatMap(([vx, vy]) => ['0', 'VERTEX', '8', layer, '10', vx, '20', vy, '30', '0']),
    '0', 'SEQEND',
    '8', layer,
  ];
}

function dxfLine(
  layer: string,
  x1Mm: number,
  y1Mm: number,
  x2Mm: number,
  y2Mm: number,
  sheetH: number,
  unit: UnitSystem,
  offsetX = 0
): string[] {
  return [
    '0', 'LINE',
    '8', layer,
    '10', scaleCoord(x1Mm + offsetX, unit),
    '20', scaleCoord(sheetH - y1Mm, unit),
    '11', scaleCoord(x2Mm + offsetX, unit),
    '21', scaleCoord(sheetH - y2Mm, unit),
  ];
}

function dxfText(
  layer: string,
  x: number,
  y: number,
  heightMm: number,
  text: string,
  sheetH: number,
  unit: UnitSystem,
  offsetX = 0
): string[] {
  return [
    '0', 'TEXT',
    '8', layer,
    '10', scaleCoord(x + offsetX, unit),
    '20', scaleCoord(sheetH - y, unit),
    '40', scaleCoord(heightMm, unit),
    '1', sanitizeDxfText(text),
  ];
}

const LAYERS: Array<[name: string, color: number]> = [
  ['0', 7],
  ['SHEET', 7],
  ['PARTS', 4],
  ['OFFCUTS', 3],
  ['LABELS', 2],
  ['CUTS', 1],
];

/**
 * Формат R12 (AC1009): более новые требуют handles и метки подклассов,
 * без которых AutoCAD файл не открывает.
 */
function dxfHeader(): string[] {
  return [
    '0', 'SECTION',
    '2', 'HEADER',
    '9', '$ACADVER',
    '1', 'AC1009',
    '0', 'ENDSEC',
    '0', 'SECTION',
    '2', 'TABLES',
    '0', 'TABLE',
    '2', 'LTYPE',
    '70', '1',
    '0', 'LTYPE', '2', 'CONTINUOUS', '70', '0', '3', 'Solid line', '72', '65', '73', '0', '40', '0',
    '0', 'ENDTAB',
    '0', 'TABLE',
    '2', 'LAYER',
    '70', String(LAYERS.length),
    ...LAYERS.flatMap(([name, color]) => [
      '0', 'LAYER', '2', name, '70', '0', '62', String(color), '6', 'CONTINUOUS',
    ]),
    '0', 'ENDTAB',
    '0', 'ENDSEC',
    '0', 'SECTION',
    '2', 'ENTITIES',
  ];
}

function appendSheetEntities(
  lines: string[],
  sheet: SheetLayout,
  material: MaterialSheet,
  unit: UnitSystem,
  offsetX = 0
): void {
  const dims = (w: number, h: number) => `${scaleCoord(w, unit)}x${scaleCoord(h, unit)}`;

  // Внешний контур листа
  lines.push(...dxfRect('SHEET', 0, 0, sheet.width, sheet.height, sheet.height, unit, offsetX));

  // Линия опиловки
  if (sheet.trim > 0 && sheet.width > sheet.trim * 2 && sheet.height > sheet.trim * 2) {
    lines.push(
      ...dxfRect(
        'SHEET',
        sheet.trim,
        sheet.trim,
        sheet.width - sheet.trim * 2,
        sheet.height - sheet.trim * 2,
        sheet.height,
        unit,
        offsetX
      )
    );
  }

  // Детали + подписи
  for (const part of sheet.parts) {
    lines.push(
      ...dxfRect('PARTS', part.x, part.y, part.width, part.height, sheet.height, unit, offsetX)
    );
    const textH = Math.max(14, Math.min(36, Math.min(part.width, part.height) * 0.14));
    const label = `#${part.labelIndex} ${part.code} ${dims(part.width, part.height)}`;
    lines.push(
      ...dxfText(
        'LABELS',
        part.x + 15,
        part.y + part.height / 2 + textH / 2,
        textH,
        label,
        sheet.height,
        unit,
        offsetX
      )
    );
  }

  // Деловые остатки
  for (const rem of sheet.remnants) {
    lines.push(
      ...dxfRect('OFFCUTS', rem.x, rem.y, rem.width, rem.height, sheet.height, unit, offsetX)
    );
    lines.push(
      ...dxfText(
        'OFFCUTS',
        rem.x + 20,
        rem.y + rem.height / 2,
        24,
        `OFFCUT ${dims(rem.width, rem.height)}`,
        sheet.height,
        unit,
        offsetX
      )
    );
  }

  // Сквозные линии реза (для форматного станка)
  if (sheet.cutLines) {
    for (const cut of sheet.cutLines) {
      lines.push(
        ...dxfLine('CUTS', cut.x1, cut.y1, cut.x2, cut.y2, sheet.height, unit, offsetX)
      );
    }
  }

  // Заголовок листа над чертежом
  lines.push(
    ...dxfText(
      'LABELS',
      0,
      -40,
      32,
      `${material.code} Sheet #${sheet.sheetIndex + 1} (${dims(sheet.width, sheet.height)} ${unit})`,
      sheet.height,
      unit,
      offsetX
    )
  );
}

/**
 * Генерирует ASCII DXF R12 для одного листа раскроя.
 */
export function buildSheetDxf(
  sheet: SheetLayout,
  material: MaterialSheet,
  unit: UnitSystem = 'mm'
): string {
  const lines = dxfHeader();
  appendSheetEntities(lines, sheet, material, unit, 0);
  lines.push('0', 'ENDSEC', '0', 'EOF');
  return lines.join('\n') + '\n';
}

/**
 * Генерирует объединённый multi-sheet ASCII DXF со всеми листами проекта,
 * разложенными в ряд с отступом 300 мм — удобно для открытия в AutoCAD / VCarve за один раз.
 */
export function buildProjectDxf(packing: PackingSummary, unit: UnitSystem = 'mm'): string {
  const lines = dxfHeader();
  let offsetX = 0;
  const GAP_MM = 300;
  for (const m of packing.byMaterial) {
    for (const sh of m.sheets) {
      appendSheetEntities(lines, sh, m.material, unit, offsetX);
      offsetX += sh.width + GAP_MM;
    }
  }
  lines.push('0', 'ENDSEC', '0', 'EOF');
  return lines.join('\n') + '\n';
}

export function downloadSheetDxf(
  sheet: SheetLayout,
  material: MaterialSheet,
  orderNumber: string,
  unit: UnitSystem = 'mm'
): void {
  const content = buildSheetDxf(sheet, material, unit);
  const blob = new Blob([content], { type: 'application/dxf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeOrder = sanitizeFilename(orderNumber, 'order');
  const safeMat = sanitizeFilename(material.code, 'mat');
  a.href = url;
  a.download = `cutcraft-${safeOrder}-${safeMat}-sheet-${sheet.sheetIndex + 1}.dxf`;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadProjectDxf(
  packing: PackingSummary,
  orderNumber: string,
  unit: UnitSystem = 'mm'
): void {
  const content = buildProjectDxf(packing, unit);
  const blob = new Blob([content], { type: 'application/dxf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeOrder = sanitizeFilename(orderNumber, 'order');
  a.href = url;
  a.download = `cutcraft-${safeOrder}-all-sheets.dxf`;
  a.click();
  URL.revokeObjectURL(url);
}
