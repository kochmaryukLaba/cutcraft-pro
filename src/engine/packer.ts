import {
  CutLine,
  CuttingMachine,
  CuttingSettings,
  EdgeThicknessMode,
  EdgeType,
  MaterialPackingResult,
  MaterialSheet,
  PackingSummary,
  PartEdges,
  PartItem,
  PlacedPart,
  RemnantRect,
  SheetLayout,
  StockRemnant,
  StrategyBenchmark,
  UnplacedPart,
} from '../types';

export function edgeThicknessMm(edge: EdgeType): number {
  if (edge === 'pvc20') return 2;
  if (edge === 'pvc04') return 0.4;
  return 0;
}

export function resolveEdgeThicknessMode(settings: CuttingSettings): EdgeThicknessMode {
  return settings.edgeThicknessMode === 'finished' ? 'finished' : 'cut';
}

/** Пильные размеры детали с учётом режима толщины кромки. */
export function getCutDimensions(
  part: Pick<PartItem, 'width' | 'height' | 'edges'>,
  mode: EdgeThicknessMode
): { cutW: number; cutH: number } {
  if (mode !== 'finished') {
    return { cutW: part.width, cutH: part.height };
  }
  const cutW = Math.max(
    10,
    Math.round((part.width - edgeThicknessMm(part.edges.left) - edgeThicknessMm(part.edges.right)) * 10) / 10
  );
  const cutH = Math.max(
    10,
    Math.round((part.height - edgeThicknessMm(part.edges.top) - edgeThicknessMm(part.edges.bottom)) * 10) / 10
  );
  return { cutW, cutH };
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface ExpandedPart {
  uid: string;
  partId: string;
  code: string;
  name: string;
  w: number;
  h: number;
  finishedW: number;
  finishedH: number;
  canRotate: boolean;
  edges: PartEdges;
  colorIndex: number;
}

interface RawSheetResult {
  placed: PlacedPart[];
  freeRects: Rect[];
  /** Сколько вычесть из ширины и высоты freeRects, чтобы получить чистый остаток. */
  freeInset: number;
}

type HeuristicType = 'maxrects-bssf' | 'maxrects-baf' | 'guillotine';
type SplitRule = 'max-area' | 'min-area';

function rotateEdges(edges: PartEdges): PartEdges {
  return {
    top: edges.left,
    right: edges.top,
    bottom: edges.right,
    left: edges.bottom,
  };
}

function rectsIntersect(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function isContainedIn(a: Rect, b: Rect): boolean {
  return a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
}

function pruneFreeRects(rects: Rect[]): Rect[] {
  const result: Rect[] = [];
  for (let i = 0; i < rects.length; i++) {
    const a = rects[i];
    if (a.w <= 0 || a.h <= 0) continue;
    let contained = false;
    for (let j = 0; j < rects.length; j++) {
      if (i === j) continue;
      if (isContainedIn(a, rects[j])) {
        if (
          a.x === rects[j].x &&
          a.y === rects[j].y &&
          a.w === rects[j].w &&
          a.h === rects[j].h &&
          i < j
        ) {
          continue;
        }
        contained = true;
        break;
      }
    }
    if (!contained) result.push(a);
  }
  return result;
}

function subtractRect(free: Rect, used: Rect): Rect[] {
  if (!rectsIntersect(free, used)) return [free];
  const out: Rect[] = [];

  if (used.y > free.y && used.y < free.y + free.h) {
    out.push({ x: free.x, y: free.y, w: free.w, h: used.y - free.y });
  }
  if (used.y + used.h < free.y + free.h) {
    out.push({
      x: free.x,
      y: used.y + used.h,
      w: free.w,
      h: free.y + free.h - (used.y + used.h),
    });
  }
  if (used.x > free.x && used.x < free.x + free.w) {
    out.push({ x: free.x, y: free.y, w: used.x - free.x, h: free.h });
  }
  if (used.x + used.w < free.x + free.w) {
    out.push({
      x: used.x + used.w,
      y: free.y,
      w: free.x + free.w - (used.x + used.w),
      h: free.h,
    });
  }
  return out;
}

/**
 * Каждая деталь занимает (w + kerf) × (h + kerf) в области, увеличенной на kerf.
 * Так пропил соблюдается со всех сторон, в каком бы порядке детали ни легли.
 */
function packMaxRects(
  parts: ExpandedPart[],
  usableW: number,
  usableH: number,
  kerf: number,
  mode: 'bssf' | 'baf'
): RawSheetResult[] {
  const sheets: RawSheetResult[] = [];

  const createSheet = (): RawSheetResult => ({
    placed: [],
    freeRects: [{ x: 0, y: 0, w: usableW + kerf, h: usableH + kerf }],
    freeInset: kerf,
  });

  const findBestInSheet = (sheet: RawSheetResult, source: ExpandedPart) => {
    const part = { w: source.w + kerf, h: source.h + kerf, canRotate: source.canRotate };
    let bestScore1 = Infinity;
    let bestScore2 = Infinity;
    let bestRect: { x: number; y: number; w: number; h: number; rotated: boolean } | null = null;

    for (const free of sheet.freeRects) {
      if (part.w <= free.w && part.h <= free.h) {
        const leftoverH = Math.abs(free.w - part.w);
        const leftoverV = Math.abs(free.h - part.h);
        const shortSide = Math.min(leftoverH, leftoverV);
        const longSide = Math.max(leftoverH, leftoverV);
        const areaFit = free.w * free.h - part.w * part.h;

        const s1 = mode === 'bssf' ? shortSide : areaFit;
        const s2 = mode === 'bssf' ? longSide : shortSide;

        if (s1 < bestScore1 || (s1 === bestScore1 && s2 < bestScore2)) {
          bestScore1 = s1;
          bestScore2 = s2;
          bestRect = { x: free.x, y: free.y, w: part.w, h: part.h, rotated: false };
        }
      }

      if (part.canRotate && part.w !== part.h && part.h <= free.w && part.w <= free.h) {
        const leftoverH = Math.abs(free.w - part.h);
        const leftoverV = Math.abs(free.h - part.w);
        const shortSide = Math.min(leftoverH, leftoverV);
        const longSide = Math.max(leftoverH, leftoverV);
        const areaFit = free.w * free.h - part.w * part.h;

        const s1 = mode === 'bssf' ? shortSide : areaFit;
        const s2 = mode === 'bssf' ? longSide : shortSide;

        if (s1 < bestScore1 || (s1 === bestScore1 && s2 < bestScore2)) {
          bestScore1 = s1;
          bestScore2 = s2;
          bestRect = { x: free.x, y: free.y, w: part.h, h: part.w, rotated: true };
        }
      }
    }

    return bestRect ? { ...bestRect, score1: bestScore1, score2: bestScore2 } : null;
  };

  for (const part of parts) {
    let chosenSheetIdx = -1;
    let bestPlacement: ReturnType<typeof findBestInSheet> = null;

    for (let i = 0; i < sheets.length; i++) {
      const candidate = findBestInSheet(sheets[i], part);
      if (candidate) {
        if (
          !bestPlacement ||
          candidate.score1 < bestPlacement.score1 ||
          (candidate.score1 === bestPlacement.score1 && candidate.score2 < bestPlacement.score2)
        ) {
          bestPlacement = candidate;
          chosenSheetIdx = i;
        }
      }
    }

    if (chosenSheetIdx === -1) {
      const newSheet = createSheet();
      const candidate = findBestInSheet(newSheet, part);
      if (!candidate) continue;
      sheets.push(newSheet);
      chosenSheetIdx = sheets.length - 1;
      bestPlacement = candidate;
    }

    const sheet = sheets[chosenSheetIdx];
    const bp = bestPlacement!;

    sheet.placed.push({
      uid: part.uid,
      partId: part.partId,
      code: part.code,
      labelIndex: sheet.placed.length + 1,
      name: part.name,
      x: bp.x,
      y: bp.y,
      width: bp.w - kerf,
      height: bp.h - kerf,
      origWidth: part.w,
      origHeight: part.h,
      finishedWidth: part.finishedW,
      finishedHeight: part.finishedH,
      rotated: bp.rotated,
      edges: bp.rotated ? rotateEdges(part.edges) : part.edges,
      origEdges: part.edges,
      colorIndex: part.colorIndex,
    });

    const usedWithKerf: Rect = { x: bp.x, y: bp.y, w: bp.w, h: bp.h };

    const nextFree: Rect[] = [];
    for (const free of sheet.freeRects) {
      nextFree.push(...subtractRect(free, usedWithKerf));
    }
    sheet.freeRects = pruneFreeRects(nextFree);
  }

  return sheets;
}

function packGuillotine(
  parts: ExpandedPart[],
  usableW: number,
  usableH: number,
  kerf: number,
  splitRule: SplitRule
): RawSheetResult[] {
  const sheets: RawSheetResult[] = [];

  const createSheet = (): RawSheetResult => ({
    placed: [],
    freeRects: [{ x: 0, y: 0, w: usableW, h: usableH }],
    freeInset: 0,
  });

  for (const part of parts) {
    let bestSheetIdx = -1;
    let bestFreeIdx = -1;
    let bestScore = Infinity;
    let bestRotated = false;

    for (let s = 0; s < sheets.length; s++) {
      const freeList = sheets[s].freeRects;
      for (let f = 0; f < freeList.length; f++) {
        const free = freeList[f];
        if (part.w <= free.w && part.h <= free.h) {
          const score = Math.min(free.w - part.w, free.h - part.h);
          if (score < bestScore) {
            bestScore = score;
            bestSheetIdx = s;
            bestFreeIdx = f;
            bestRotated = false;
          }
        }
        if (part.canRotate && part.w !== part.h && part.h <= free.w && part.w <= free.h) {
          const score = Math.min(free.w - part.h, free.h - part.w);
          if (score < bestScore) {
            bestScore = score;
            bestSheetIdx = s;
            bestFreeIdx = f;
            bestRotated = true;
          }
        }
      }
    }

    if (bestSheetIdx === -1) {
      const newSheet = createSheet();
      const free = newSheet.freeRects[0];
      if (part.w <= free.w && part.h <= free.h) {
        bestRotated = false;
      } else if (part.canRotate && part.h <= free.w && part.w <= free.h) {
        bestRotated = true;
      } else {
        continue;
      }
      sheets.push(newSheet);
      bestSheetIdx = sheets.length - 1;
      bestFreeIdx = 0;
    }

    const sheet = sheets[bestSheetIdx];
    const free = sheet.freeRects[bestFreeIdx];
    const pw = bestRotated ? part.h : part.w;
    const ph = bestRotated ? part.w : part.h;

    sheet.placed.push({
      uid: part.uid,
      partId: part.partId,
      code: part.code,
      labelIndex: sheet.placed.length + 1,
      name: part.name,
      x: free.x,
      y: free.y,
      width: pw,
      height: ph,
      origWidth: part.w,
      origHeight: part.h,
      finishedWidth: part.finishedW,
      finishedHeight: part.finishedH,
      rotated: bestRotated,
      edges: bestRotated ? rotateEdges(part.edges) : part.edges,
      origEdges: part.edges,
      colorIndex: part.colorIndex,
    });

    sheet.freeRects.splice(bestFreeIdx, 1);

    const remW = free.w - pw - kerf;
    const remH = free.h - ph - kerf;

    const splitVertically = splitRule === 'max-area' ? remW > remH : remW <= remH;
    if (splitVertically) {
      if (remW > 0) {
        sheet.freeRects.push({ x: free.x + pw + kerf, y: free.y, w: remW, h: free.h });
      }
      if (remH > 0) {
        sheet.freeRects.push({ x: free.x, y: free.y + ph + kerf, w: pw, h: remH });
      }
    } else {
      if (remH > 0) {
        sheet.freeRects.push({ x: free.x, y: free.y + ph + kerf, w: free.w, h: remH });
      }
      if (remW > 0) {
        sheet.freeRects.push({ x: free.x + pw + kerf, y: free.y, w: remW, h: ph });
      }
    }
  }

  return sheets;
}

function countNaiveSheets(
  parts: ExpandedPart[],
  usableW: number,
  usableH: number,
  kerf: number
): number {
  if (parts.length === 0) return 0;
  let sheets = 1;
  let cursorX = 0;
  let cursorY = 0;
  let shelfH = 0;

  for (const p of parts) {
    let w = p.w;
    let h = p.h;
    if (w > usableW || h > usableH) {
      if (p.canRotate && h <= usableW && w <= usableH) {
        [w, h] = [h, w];
      } else {
        continue;
      }
    }
    if (cursorX + w > usableW) {
      cursorX = 0;
      cursorY += shelfH + kerf;
      shelfH = 0;
    }
    if (cursorY + h > usableH) {
      sheets++;
      cursorX = 0;
      cursorY = 0;
      shelfH = 0;
    }
    cursorX += w + kerf;
    shelfH = Math.max(shelfH, h);
  }
  return sheets;
}

function extractNonOverlappingRemnants(
  freeRects: Rect[],
  inset: number,
  minW: number,
  minH: number,
  trim: number
): RemnantRect[] {
  const qualifies = (r: Rect) => {
    const w = r.w - inset;
    const h = r.h - inset;
    return (w >= minW && h >= minH) || (w >= minH && h >= minW);
  };

  let pool = freeRects.filter(qualifies).sort((a, b) => b.w * b.h - a.w * a.h);
  const chosen: Rect[] = [];

  while (pool.length > 0) {
    const best = pool.shift()!;
    chosen.push(best);
    const nextPool: Rect[] = [];
    for (const r of pool) {
      if (rectsIntersect(r, best)) {
        nextPool.push(...subtractRect(r, best).filter(qualifies));
      } else {
        nextPool.push(r);
      }
    }
    pool = nextPool.sort((a, b) => b.w * b.h - a.w * a.h);
  }

  return chosen.map((r) => {
    const w = Math.floor(r.w - inset);
    const h = Math.floor(r.h - inset);
    return { x: r.x + trim, y: r.y + trim, width: w, height: h, areaM2: (w * h) / 1_000_000 };
  });
}

function calculateSheetCutLengthM(
  placed: PlacedPart[],
  usableW: number,
  usableH: number,
  trim: number,
  kerf: number
): number {
  let totalMm = 0;
  if (trim > 0) {
    totalMm += 2 * (usableW + usableH);
  }

  const mergeSegments = (segs: Array<[number, number]>): number => {
    if (segs.length === 0) return 0;
    const sorted = [...segs].sort((a, b) => a[0] - b[0]);
    let sum = 0;
    let [curStart, curEnd] = sorted[0];
    for (let i = 1; i < sorted.length; i++) {
      const [s, e] = sorted[i];
      if (s <= curEnd + kerf + 1) {
        curEnd = Math.max(curEnd, e);
      } else {
        sum += curEnd - curStart;
        curStart = s;
        curEnd = e;
      }
    }
    sum += curEnd - curStart;
    return sum;
  };

  const hLines = new Map<number, Array<[number, number]>>();
  const vLines = new Map<number, Array<[number, number]>>();
  const bucket = Math.max(kerf + 1, 2);

  const addLine = (map: Map<number, Array<[number, number]>>, coord: number, start: number, end: number) => {
    const key = Math.round(coord / bucket) * bucket;
    const arr = map.get(key) ?? [];
    arr.push([start, end]);
    map.set(key, arr);
  };

  for (const p of placed) {
    if (p.x + p.width < usableW - 1) addLine(vLines, p.x + p.width, p.y, p.y + p.height);
    if (p.x > 1) addLine(vLines, p.x, p.y, p.y + p.height);
    if (p.y + p.height < usableH - 1) addLine(hLines, p.y + p.height, p.x, p.x + p.width);
    if (p.y > 1) addLine(hLines, p.y, p.x, p.x + p.width);
  }

  for (const segs of hLines.values()) totalMm += mergeSegments(segs);
  for (const segs of vLines.values()) totalMm += mergeSegments(segs);

  return totalMm / 1000;
}

/**
 * Последовательность сквозных резов для форматного станка по готовой раскладке.
 * Диск занимает полосу шириной kerf, поэтому рез возможен только там, где вся полоса
 * свободна. Деловые остатки участвуют наравне с деталями, чтобы их не разрезало.
 */
export function extractGuillotineCutLines(
  parts: PlacedPart[],
  sheetWidth: number,
  sheetHeight: number,
  trim: number,
  kerf: number,
  remnants: RemnantRect[] = []
): CutLine[] {
  if (parts.length === 0) return [];
  const lines: CutLine[] = [];
  const EPS = 0.05;
  // Размеры остатков округлены вниз до миллиметра, такую полоску срезать не нужно.
  const MIN_STRIP = 1;

  interface Box {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  }

  const addV = (x: number, r: Box) =>
    lines.push({ order: lines.length + 1, orientation: 'V', x1: x, y1: r.y0, x2: x, y2: r.y1 });
  const addH = (y: number, r: Box) =>
    lines.push({ order: lines.length + 1, orientation: 'H', x1: r.x0, y1: y, x2: r.x1, y2: y });

  const split = (items: Box[], start: Box) => {
    const region = { ...start };
    const bounds: Box = {
      x0: Math.min(...items.map((i) => i.x0)),
      y0: Math.min(...items.map((i) => i.y0)),
      x1: Math.max(...items.map((i) => i.x1)),
      y1: Math.max(...items.map((i) => i.y1)),
    };

    // Срезаем пустые края, начиная с самого большого куска
    for (;;) {
      const w = region.x1 - region.x0;
      const h = region.y1 - region.y0;
      const strips = [
        { side: 'x1' as const, size: region.x1 - bounds.x1, len: h },
        { side: 'y1' as const, size: region.y1 - bounds.y1, len: w },
        { side: 'x0' as const, size: bounds.x0 - region.x0, len: h },
        { side: 'y0' as const, size: bounds.y0 - region.y0, len: w },
      ].filter((s) => s.size > MIN_STRIP);
      if (strips.length === 0) break;
      const { side } = strips.reduce((a, b) => (b.size * b.len > a.size * a.len ? b : a));
      // Полоску уже диска снимает его край, поэтому центр может выйти за кромку заготовки
      const at = bounds[side] + (side === 'x1' || side === 'y1' ? kerf / 2 : -kerf / 2);
      if (side === 'x0' || side === 'x1') addV(at, region);
      else addH(at, region);
      region[side] = bounds[side];
    }

    if (items.length === 1) return;

    for (const [lo, hi, add] of [
      ['x0', 'x1', addV],
      ['y0', 'y1', addH],
    ] as const) {
      const edges = Array.from(new Set(items.map((i) => i[hi]))).sort((a, b) => a - b);
      for (const edge of edges) {
        const before = items.filter((i) => i[hi] <= edge + EPS);
        const after = items.filter((i) => i[lo] >= edge + kerf - EPS);
        if (after.length === 0 || before.length + after.length !== items.length) continue;
        add(edge + kerf / 2, region);
        split(before, { ...region, [hi]: edge });
        split(after, { ...region, [lo]: edge + kerf });
        return;
      }
    }
  };

  const toBox = (r: { x: number; y: number; width: number; height: number }): Box => ({
    x0: r.x,
    y0: r.y,
    x1: r.x + r.width,
    y1: r.y + r.height,
  });
  split([...parts, ...remnants].map(toBox), {
    x0: trim,
    y0: trim,
    x1: sheetWidth - trim,
    y1: sheetHeight - trim,
  });
  return lines;
}

const SORT_VARIANTS: Array<{ label: string; compare: (a: ExpandedPart, b: ExpandedPart) => number }> = [
  { label: 'Area', compare: (a, b) => b.w * b.h - a.w * a.h || Math.max(b.w, b.h) - Math.max(a.w, a.h) },
  { label: 'MaxSide', compare: (a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h) || b.w * b.h - a.w * a.h },
  { label: 'Width', compare: (a, b) => b.w - a.w || b.h - a.h },
  { label: 'Height', compare: (a, b) => b.h - a.h || b.w - a.w },
];

const HEURISTICS_BY_MACHINE: Record<CuttingMachine, HeuristicType[]> = {
  saw: ['guillotine'],
  nesting: ['maxrects-bssf', 'maxrects-baf', 'guillotine'],
};

const SPLIT_RULES: SplitRule[] = ['max-area', 'min-area'];

/** В проектах, сохранённых до появления настройки, поля machine нет. */
export function resolveMachine(settings: CuttingSettings): CuttingMachine {
  return settings.machine === 'nesting' ? 'nesting' : 'saw';
}

/** Сколько вариантов раскладки перебирает режим «авто». */
export function countAutoVariants(machine: CuttingMachine): number {
  return HEURISTICS_BY_MACHINE[machine].reduce(
    (n, h) => n + SORT_VARIANTS.length * (h === 'guillotine' ? SPLIT_RULES.length : 1),
    0
  );
}

function packMaterial(
  material: MaterialSheet,
  materialParts: PartItem[],
  settings: CuttingSettings,
  matLetter: string,
  stockRemnants: StockRemnant[] = []
): MaterialPackingResult {
  const trim = Math.max(0, settings.trim);
  const usableW = Math.max(0, material.width - trim * 2);
  const usableH = Math.max(0, material.height - trim * 2);

  const expanded: ExpandedPart[] = [];
  const unplacedParts: PartItem[] = [];

  const edgeMode = resolveEdgeThicknessMode(settings);

  materialParts.forEach((part, idx) => {
    const { cutW, cutH } = getCutDimensions(part, edgeMode);
    const canRotate = part.allowRotate || (material.hasGrain && !settings.respectGrain);
    const fitsNormal = cutW <= usableW && cutH <= usableH;
    const fitsRotated = canRotate && cutH <= usableW && cutW <= usableH;

    if (!fitsNormal && !fitsRotated) {
      unplacedParts.push(part);
      return;
    }

    const codePrefix = `${matLetter}-${String(idx + 1).padStart(2, '0')}`;
    for (let q = 0; q < part.qty; q++) {
      expanded.push({
        uid: `${part.id}_${q + 1}`,
        partId: part.id,
        code: part.qty > 1 ? `${codePrefix}.${q + 1}` : codePrefix,
        name: part.name,
        w: cutW,
        h: cutH,
        finishedW: part.width,
        finishedH: part.height,
        canRotate,
        edges: part.edges,
        colorIndex: idx,
      });
    }
  });

  if (expanded.length === 0) {
    return {
      material,
      strategyUsed: '—',
      benchmarks: [],
      sheets: [],
      totalPartsPlaced: 0,
      unplacedParts,
      totalSheetAreaM2: 0,
      totalUsedAreaM2: 0,
      totalRemnantAreaM2: 0,
      totalWasteAreaM2: 0,
      utilizationPercent: 0,
      totalCutLengthM: 0,
      naiveSheetsCount: 0,
      savedSheetsCount: 0,
      savedMoney: 0,
    };
  }

  const sheetFullAreaM2 = (material.width * material.height) / 1_000_000;
  const machine = resolveMachine(settings);

  // Сначала раскраиваем детали по подходящим остаткам со склада (если опция включена)
  const stockSheets: SheetLayout[] = [];
  let partsForNewSheets = expanded;

  if (settings.useStockRemnants && stockRemnants.length > 0) {
    const matchingStock = stockRemnants
      .filter((r) => r.materialCode === material.code && r.thickness === material.thickness)
      .sort((a, b) => a.width * a.height - b.width * b.height);

    let remaining = [...expanded].sort(
      (a, b) => b.w * b.h - a.w * a.h || Math.max(b.w, b.h) - Math.max(a.w, a.h)
    );

    for (const rem of matchingStock) {
      if (remaining.length === 0) break;
      const fitting = remaining.filter(
        (p) =>
          (p.w <= rem.width && p.h <= rem.height) ||
          (p.canRotate && p.h <= rem.width && p.w <= rem.height)
      );
      if (fitting.length === 0) continue;

      const rawList =
        machine === 'saw'
          ? packGuillotine(fitting, rem.width, rem.height, settings.kerf, 'max-area')
          : packMaxRects(fitting, rem.width, rem.height, settings.kerf, 'bssf');

      const first = rawList[0];
      if (!first || first.placed.length === 0) continue;

      const placedUids = new Set(first.placed.map((p) => p.uid));
      remaining = remaining.filter((p) => !placedUids.has(p.uid));

      const remAreaFull = (rem.width * rem.height) / 1_000_000;
      const usedAreaM2 = first.placed.reduce((acc, p) => acc + (p.width * p.height) / 1_000_000, 0);
      const subRemnants = extractNonOverlappingRemnants(
        first.freeRects,
        first.freeInset,
        settings.minRemnantW,
        settings.minRemnantH,
        0
      );
      const remnantAreaM2 = subRemnants.reduce((acc, r) => acc + r.areaM2, 0);
      const wasteAreaM2 = Math.max(0, remAreaFull - usedAreaM2 - remnantAreaM2);
      const cutLengthM = calculateSheetCutLengthM(
        first.placed,
        rem.width,
        rem.height,
        0,
        settings.kerf
      );

      const placedStock = first.placed.map((p, pIdx) => ({ ...p, labelIndex: pIdx + 1 }));
      const stockCutLines =
        machine === 'saw'
          ? extractGuillotineCutLines(
              placedStock,
              rem.width,
              rem.height,
              0,
              settings.kerf,
              subRemnants
            )
          : undefined;

      stockSheets.push({
        sheetIndex: stockSheets.length,
        materialId: material.id,
        width: rem.width,
        height: rem.height,
        trim: 0,
        isFromStock: true,
        stockRemnantId: rem.id,
        stockValueUsd: rem.estimatedValueUsd,
        parts: placedStock,
        remnants: subRemnants,
        cutLines: stockCutLines,
        usedAreaM2,
        remnantAreaM2,
        wasteAreaM2,
        utilizationPercent: remAreaFull > 0 ? (usedAreaM2 / remAreaFull) * 100 : 0,
        cutLengthM,
      });
    }

    partsForNewSheets = remaining;
  }

  const totalPartsAreaM2 = partsForNewSheets.reduce((s, p) => s + (p.w * p.h) / 1_000_000, 0);

  const sortedLists = SORT_VARIANTS.map((v) => ({
    label: v.label,
    list: [...partsForNewSheets].sort(v.compare),
  }));

  const allHeuristics = HEURISTICS_BY_MACHINE[machine];
  const requested = allHeuristics.filter((h) => h === settings.strategy);
  const allowedHeuristics = requested.length > 0 ? requested : allHeuristics;

  let bestRaw: RawSheetResult[] = [];
  let bestLabel = stockSheets.length > 0 ? 'Stock Offcuts' : '—';
  let bestSheetCount = Infinity;
  let bestLastSheetUsedArea = Infinity;

  const benchMap = new Map<string, { sheetsCount: number; util: number }>();

  if (partsForNewSheets.length > 0) {
    for (const h of allHeuristics) {
      let hBestSheets = Infinity;
      let hBestLastUsed = Infinity;
      let hBestRaw: RawSheetResult[] = [];
      let hBestSort = 'Area';

      const candidates = sortedLists.flatMap(({ label, list }) =>
        h === 'guillotine'
          ? SPLIT_RULES.map((rule) => ({
              label,
              raw: packGuillotine(list, usableW, usableH, settings.kerf, rule),
            }))
          : [
              {
                label,
                raw: packMaxRects(list, usableW, usableH, settings.kerf, h === 'maxrects-bssf' ? 'bssf' : 'baf'),
              },
            ]
      );

      for (const { label, raw } of candidates) {
        const sheetCount = raw.length;
        const lastUsed =
          raw.length > 0
            ? raw[raw.length - 1].placed.reduce((s, p) => s + p.width * p.height, 0)
            : 0;

        if (sheetCount < hBestSheets || (sheetCount === hBestSheets && lastUsed < hBestLastUsed)) {
          hBestSheets = sheetCount;
          hBestLastUsed = lastUsed;
          hBestRaw = raw;
          hBestSort = label;
        }
      }

      const hName =
        h === 'maxrects-bssf'
          ? 'MaxRects BSSF'
          : h === 'maxrects-baf'
            ? 'MaxRects BAF'
            : 'Guillotine';

      const util = hBestSheets > 0 ? (totalPartsAreaM2 / (hBestSheets * sheetFullAreaM2)) * 100 : 0;
      benchMap.set(hName, { sheetsCount: hBestSheets, util });

      if (
        allowedHeuristics.includes(h) &&
        (hBestSheets < bestSheetCount ||
          (hBestSheets === bestSheetCount && hBestLastUsed < bestLastSheetUsedArea))
      ) {
        bestSheetCount = hBestSheets;
        bestLastSheetUsedArea = hBestLastUsed;
        bestRaw = hBestRaw;
        bestLabel = `${hName} (${hBestSort})`;
      }
    }
  }

  const naiveSheetsCount = countNaiveSheets(expanded, usableW, usableH, settings.kerf);
  // В таблице все строки считаются по одним деталям: тем, что не поместились на складские куски.
  // Экономия (savedSheetsCount) — по всем деталям, иначе пропадёт выгода от склада.
  const benchNaiveSheets = countNaiveSheets(partsForNewSheets, usableW, usableH, settings.kerf);
  const benchNaiveUtil =
    benchNaiveSheets > 0 ? (totalPartsAreaM2 / (benchNaiveSheets * sheetFullAreaM2)) * 100 : 0;

  const benchmarks: StrategyBenchmark[] = Array.from(benchMap.entries()).map(([name, data]) => ({
    name,
    sheetsCount: data.sheetsCount,
    utilizationPercent: data.util,
    isSelected: bestLabel.startsWith(name),
  }));

  if (partsForNewSheets.length > 0) {
    benchmarks.push({
      name: 'Baseline (Unoptimized)',
      sheetsCount: benchNaiveSheets,
      utilizationPercent: benchNaiveUtil,
      isSelected: false,
      isNaive: true,
    });
  }

  const newSheets: SheetLayout[] = bestRaw.map((raw, idx) => {
    const shiftedParts: PlacedPart[] = raw.placed.map((p, pIdx) => ({
      ...p,
      labelIndex: pIdx + 1,
      x: p.x + settings.trim,
      y: p.y + settings.trim,
    }));

    const usedAreaM2 = raw.placed.reduce((acc, p) => acc + (p.width * p.height) / 1_000_000, 0);
    const remnants = extractNonOverlappingRemnants(
      raw.freeRects,
      raw.freeInset,
      settings.minRemnantW,
      settings.minRemnantH,
      settings.trim
    );
    const remnantAreaM2 = remnants.reduce((acc, r) => acc + r.areaM2, 0);
    const wasteAreaM2 = Math.max(0, sheetFullAreaM2 - usedAreaM2 - remnantAreaM2);
    const utilizationPercent = (usedAreaM2 / sheetFullAreaM2) * 100;
    const cutLengthM = calculateSheetCutLengthM(
      raw.placed,
      usableW,
      usableH,
      settings.trim,
      settings.kerf
    );

    const cutLines =
      machine === 'saw'
        ? extractGuillotineCutLines(
            shiftedParts,
            material.width,
            material.height,
            settings.trim,
            settings.kerf,
            remnants
          )
        : undefined;

    return {
      sheetIndex: stockSheets.length + idx,
      materialId: material.id,
      width: material.width,
      height: material.height,
      trim: settings.trim,
      parts: shiftedParts,
      remnants,
      cutLines,
      usedAreaM2,
      remnantAreaM2,
      wasteAreaM2,
      utilizationPercent,
      cutLengthM,
    };
  });

  const sheets: SheetLayout[] = [...stockSheets, ...newSheets];

  const totalSheetAreaM2 = sheets.reduce((s, sh) => s + (sh.width * sh.height) / 1_000_000, 0);
  const totalUsedAreaM2 = sheets.reduce((s, sh) => s + sh.usedAreaM2, 0);
  const totalRemnantAreaM2 = sheets.reduce((s, sh) => s + sh.remnantAreaM2, 0);
  const totalWasteAreaM2 = sheets.reduce((s, sh) => s + sh.wasteAreaM2, 0);
  const totalCutLengthM = sheets.reduce((s, sh) => s + sh.cutLengthM, 0);
  const utilizationPercent = totalSheetAreaM2 > 0 ? (totalUsedAreaM2 / totalSheetAreaM2) * 100 : 0;

  const savedSheetsCount = Math.max(0, naiveSheetsCount - newSheets.length);
  const savedMoney = savedSheetsCount * material.pricePerSheet;

  return {
    material,
    strategyUsed: bestLabel,
    benchmarks,
    sheets,
    totalPartsPlaced: expanded.length,
    unplacedParts,
    totalSheetAreaM2,
    totalUsedAreaM2,
    totalRemnantAreaM2,
    totalWasteAreaM2,
    utilizationPercent,
    totalCutLengthM,
    naiveSheetsCount,
    savedSheetsCount,
    savedMoney,
  };
}

export function runPacking(
  materials: MaterialSheet[],
  parts: PartItem[],
  settings: CuttingSettings,
  stockRemnants: StockRemnant[] = []
): PackingSummary {
  const byMaterial: MaterialPackingResult[] = [];
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const availableStock = [...stockRemnants];
  const usedStockIds: string[] = [];

  materials.forEach((mat, idx) => {
    const matParts = parts.filter((p) => p.materialId === mat.id && p.qty > 0);
    if (matParts.length === 0) return;
    const res = packMaterial(mat, matParts, settings, letters[idx % letters.length], availableStock);
    for (const sh of res.sheets) {
      if (sh.isFromStock && sh.stockRemnantId) {
        usedStockIds.push(sh.stockRemnantId);
        const removeIdx = availableStock.findIndex((r) => r.id === sh.stockRemnantId);
        if (removeIdx !== -1) availableStock.splice(removeIdx, 1);
      }
    }
    byMaterial.push(res);
  });

  const totalSheets = byMaterial.reduce((s, m) => s + m.sheets.length, 0);
  const stockSheetsUsed = usedStockIds.length;
  const totalPartsPlaced = byMaterial.reduce((s, m) => s + m.totalPartsPlaced, 0);
  const materialIds = new Set(materials.map((m) => m.id));
  const unplaced: UnplacedPart[] = [
    ...byMaterial.flatMap((m) =>
      m.unplacedParts.map((part) => ({ part, reason: 'oversize' as const }))
    ),
    ...parts
      .filter((p) => p.qty > 0 && !materialIds.has(p.materialId))
      .map((part) => ({ part, reason: 'no-material' as const })),
  ];
  const totalUnplaced = unplaced.reduce((s, u) => s + u.part.qty, 0);
  const totalSheetArea = byMaterial.reduce((s, m) => s + m.totalSheetAreaM2, 0);
  const totalUsedArea = byMaterial.reduce((s, m) => s + m.totalUsedAreaM2, 0);
  const avgUtilizationPercent = totalSheetArea > 0 ? (totalUsedArea / totalSheetArea) * 100 : 0;
  const totalCutLengthM = byMaterial.reduce((s, m) => s + m.totalCutLengthM, 0);
  const totalSavedSheets = byMaterial.reduce((s, m) => s + m.savedSheetsCount, 0);
  const totalSavedMoney = byMaterial.reduce((s, m) => s + m.savedMoney, 0);

  return {
    byMaterial,
    totalSheets,
    stockSheetsUsed,
    usedStockIds,
    totalPartsPlaced,
    totalUnplaced,
    unplaced,
    avgUtilizationPercent,
    totalCutLengthM,
    totalSavedSheets,
    totalSavedMoney,
  };
}
