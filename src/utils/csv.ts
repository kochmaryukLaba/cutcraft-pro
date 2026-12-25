import {
  CurrencyCode,
  EconomicsResult,
  EdgeType,
  LanguageCode,
  MaterialSheet,
  PackingSummary,
  PartItem,
  ProjectData,
} from '../types';
import { ExchangeRates, formatMoney, formatNum } from './format';
import { sanitizeFilename, SECURITY_LIMITS } from './security';

const FORMULA_PREFIX_RE = /^[\t\r\n]*[=+\-@]/;

export function sanitizeCsvCell(value: string): string {
  const s = String(value ?? '');
  return FORMULA_PREFIX_RE.test(s) ? `'${s}` : s;
}

export function serializeCsvRow(cells: string[], delimiter = ','): string {
  return cells
    .map((c) => `"${sanitizeCsvCell(c).replace(/"/g, '""')}"`)
    .join(delimiter);
}

export function buildProjectCsv(
  project: ProjectData,
  packing: PackingSummary,
  econ: EconomicsResult,
  currency: CurrencyCode,
  rates?: ExchangeRates,
  lang: LanguageCode = 'en'
): string {
  const matMap = new Map(project.materials.map((m) => [m.id, m.name]));
  const fmtMoney = (usd: number) =>
    formatMoney(usd, currency, { exactDecimals: true, rates, lang });

  const rows: string[][] = [
    ['CUTTING LIST & BOM', project.name],
    ['Part Name', 'Material', 'Length (mm)', 'Width (mm)', 'Qty', 'Rotate', 'Edge T', 'Edge B', 'Edge L', 'Edge R'],
  ];

  for (const p of project.parts) {
    rows.push([
      p.name,
      matMap.get(p.materialId) ?? p.materialId,
      String(p.width),
      String(p.height),
      String(p.qty),
      p.allowRotate ? 'Yes' : 'No',
      p.edges.top,
      p.edges.bottom,
      p.edges.left,
      p.edges.right,
    ]);
  }

  rows.push([]);
  rows.push(['HARDWARE', 'Category', 'Qty', 'Unit', 'Unit Price', 'Total']);
  for (const h of project.hardware) {
    rows.push([
      h.name,
      h.category,
      String(h.qty),
      h.unit,
      fmtMoney(h.unitPrice),
      fmtMoney(h.qty * h.unitPrice),
    ]);
  }

  rows.push([]);
  rows.push(['PRODUCTION & ECONOMICS SUMMARY']);
  rows.push(['Total Sheets', String(packing.totalSheets)]);
  rows.push(['Average Yield (%)', formatNum(packing.avgUtilizationPercent, 1, lang)]);
  rows.push(['Total Cut Length (m)', formatNum(packing.totalCutLengthM, 1, lang)]);
  rows.push(['Total Edge Banding (m)', formatNum(econ.edges.totalMeters, 1, lang)]);
  rows.push(['Total Cost', fmtMoney(econ.baseCost)]);
  rows.push(['Client Price', fmtMoney(econ.clientPrice)]);
  rows.push(['Net Profit', fmtMoney(econ.netProfit)]);
  rows.push(['Net Margin (%)', formatNum(econ.marginPercent, 1, lang)]);

  return '\uFEFF' + rows.map((r) => serializeCsvRow(r, ',')).join('\n');
}

export function exportProjectCsv(
  project: ProjectData,
  packing: PackingSummary,
  econ: EconomicsResult,
  currency: CurrencyCode,
  rates?: ExchangeRates,
  lang: LanguageCode = 'en'
): void {
  const csvContent = buildProjectCsv(project, packing, econ, currency, rates, lang);
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `cutcraft-${sanitizeFilename(project.proposal.orderNumber, 'order')}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// --- RFC-4180 CSV Parser ---

function detectDelimiter(lines: string[]): string {
  const sample = lines.slice(0, 10);
  const candidates = ['\t', ';', ','];
  let best = ',';
  let bestScore = -1;

  for (const delim of candidates) {
    let score = 0;
    for (const line of sample) {
      const count = splitCsvLine(line, delim).cells.length - 1;
      if (count >= 2) score += count;
    }
    if (score > bestScore) {
      bestScore = score;
      best = delim;
    }
  }
  return best;
}

/** Кавычка открывает ячейку только в её начале: в «Shelf 24" deep» это дюймы. */
function splitCsvLine(line: string, delimiter: string): { cells: string[]; open: boolean } {
  const cells: string[] = [];
  let cur = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"' && cur.trim() === '') {
      cur = '';
      inQuotes = true;
    } else if (ch === delimiter) {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return { cells, open: inQuotes };
}

const MAX_LINES_PER_RECORD = 20;

/** Читает запись с номера start; в кавычках допускается перенос строки. */
function readCsvRecord(lines: string[], start: number, delimiter: string): { cells: string[]; end: number } {
  const first = splitCsvLine(lines[start], delimiter);
  let text = lines[start];
  for (let end = start + 1; first.open && end < lines.length && end < start + MAX_LINES_PER_RECORD; end++) {
    text += `\n${lines[end]}`;
    const next = splitCsvLine(text, delimiter);
    if (!next.open) return { cells: next.cells.map((c) => c.replace(/\s*\n\s*/g, ' ')), end };
  }
  return { cells: first.cells, end: start };
}

function parseLocaleNumber(raw: string): number {
  let cleaned = raw.replace(/[\s'’]/g, '');
  const comma = cleaned.lastIndexOf(',');
  const dot = cleaned.lastIndexOf('.');
  if (comma >= 0 && dot >= 0) {
    // Есть оба знака: последний отделяет дробь, другой делит тысячи
    cleaned = cleaned.split(comma > dot ? '.' : ',').join('');
  }
  cleaned = cleaned.replace(',', '.');
  if (!cleaned) return NaN;
  return Number(cleaned);
}

function parseEdgeCell(raw: string | undefined, fallback: EdgeType): EdgeType {
  if (!raw) return fallback;
  const v = raw.trim().toLowerCase();
  if (v === 'pvc20' || v === '2' || v === '2.0' || v === '2,0' || v === 'abs20') return 'pvc20';
  if (v === 'pvc04' || v === '0.4' || v === '0,4' || v === 'abs04') return 'pvc04';
  if (v === 'none' || v === '-' || v === '—' || v === '0') return 'none';
  return fallback;
}

function parseBoolCell(raw: string | undefined, fallback = true): boolean {
  if (!raw) return fallback;
  const v = raw.trim().toLowerCase();
  if (['no', 'false', '0', 'nein', 'non'].includes(v)) return false;
  if (['yes', 'true', '1', 'ja', 'sí', 'si', 'oui'].includes(v)) return true;
  return fallback;
}

export interface CsvSkippedRow {
  line: number;
  reason: 'columns' | 'dimensions' | 'qty' | 'limit';
}

export interface CsvParseResult {
  parts: PartItem[];
  skipped: CsvSkippedRow[];
}

export function parsePartsCsv(
  rawText: string,
  materials: MaterialSheet[],
  defaultMatId: string,
  defaultEdge: EdgeType
): CsvParseResult {
  const text = rawText.replace(/^\uFEFF/, '');
  const rawLines = text.split(/\r?\n/);
  const nonEmpty = rawLines.filter((l) => l.trim().length > 0);
  if (nonEmpty.length === 0) return { parts: [], skipped: [] };

  const delimiter = detectDelimiter(nonEmpty);
  const matLookup = new Map<string, string>();
  for (const m of materials) {
    matLookup.set(m.id.toLowerCase(), m.id);
    matLookup.set(m.name.toLowerCase(), m.id);
    matLookup.set(m.code.toLowerCase(), m.id);
  }

  let hasMaterialCol = false;
  let hasFullExportCols = false;
  const parts: PartItem[] = [];
  const skipped: CsvSkippedRow[] = [];
  let totalPieces = 0;

  for (let i = 0; i < rawLines.length; i++) {
    if (!rawLines[i].trim()) continue;

    const lineNo = i + 1;
    const record = readCsvRecord(rawLines, i, delimiter);
    i = record.end;
    const cols = record.cells.map((c) => c.replace(/^'(?=[=+\-@])/, ''));
    const firstUpper = (cols[0] ?? '').toUpperCase();

    // Stop at secondary sections of CutCraft exported CSV
    if ((firstUpper === 'HARDWARE' && (cols[1] ?? '').toLowerCase() === 'category') || firstUpper.startsWith('PRODUCTION & ECONOMICS')) {
      break;
    }
    // Skip title banner row
    if (firstUpper === 'CUTTING LIST & BOM') {
      continue;
    }

    // Detect header row
    const joinedLower = cols.join(' ').toLowerCase();
    const hasNumbers = cols.slice(1).some((c) => Number.isFinite(parseLocaleNumber(c)));
    if (
      !hasNumbers &&
      (joinedLower.includes('length') || joinedLower.includes('länge') || joinedLower.includes('largo') || joinedLower.includes('long')) &&
      (joinedLower.includes('width') || joinedLower.includes('breite') || joinedLower.includes('ancho') || joinedLower.includes('larg'))
    ) {
      if (cols.length >= 5 && (cols[1] ?? '').toLowerCase().includes('mat')) {
        hasMaterialCol = true;
      }
      if (cols.length >= 10) {
        hasFullExportCols = true;
      }
      continue;
    }

    // Parse data row
    let name = cols[0] || `Part #${lineNo}`;
    let matId = defaultMatId;
    let width = NaN;
    let height = NaN;
    let qty = 1;
    let allowRotate = true;
    let edges = {
      top: defaultEdge,
      bottom: 'none' as EdgeType,
      left: 'none' as EdgeType,
      right: 'none' as EdgeType,
    };

    if (hasFullExportCols || (hasMaterialCol && cols.length >= 5)) {
      const matchedMat = matLookup.get((cols[1] ?? '').toLowerCase());
      if (matchedMat) matId = matchedMat;
      width = parseLocaleNumber(cols[2] ?? '');
      height = parseLocaleNumber(cols[3] ?? '');
      qty = cols[4] ? parseLocaleNumber(cols[4]) : 1;
      if (cols.length >= 6) allowRotate = parseBoolCell(cols[5], true);
      if (cols.length >= 10) {
        edges = {
          top: parseEdgeCell(cols[6], 'none'),
          bottom: parseEdgeCell(cols[7], 'none'),
          left: parseEdgeCell(cols[8], 'none'),
          right: parseEdgeCell(cols[9], 'none'),
        };
      }
    } else {
      if (cols.length < 3) {
        skipped.push({ line: lineNo, reason: 'columns' });
        continue;
      }
      width = parseLocaleNumber(cols[1] ?? '');
      height = parseLocaleNumber(cols[2] ?? '');
      qty = cols[3] ? parseLocaleNumber(cols[3]) : 1;
    }

    if (!Number.isFinite(width) || !Number.isFinite(height) || width < 10 || height < 10) {
      skipped.push({ line: lineNo, reason: 'dimensions' });
      continue;
    }
    if (!Number.isFinite(qty) || qty < 1) {
      skipped.push({ line: lineNo, reason: 'qty' });
      continue;
    }

    const pieces = Math.round(qty);
    if (
      parts.length >= SECURITY_LIMITS.maxPartRows ||
      totalPieces + pieces > SECURITY_LIMITS.maxTotalPartPieces
    ) {
      skipped.push({ line: lineNo, reason: 'limit' });
      continue;
    }
    totalPieces += pieces;

    parts.push({
      id: `csv-${Date.now()}-${i}`,
      name,
      materialId: matId,
      width: Math.round(width * 10) / 10,
      height: Math.round(height * 10) / 10,
      qty: pieces,
      allowRotate,
      edges,
    });
  }

  return { parts, skipped };
}
