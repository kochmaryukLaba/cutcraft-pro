import { safeJsonParse } from './security';

export const PROJECTS_STORAGE_KEY = 'cutcraft_pro_workspace_intl_v3';
export const STOCK_STORAGE_KEY = 'cutcraft_pro_stock_intl_v3';

const damagedKey = (key: string) => `${key}_damaged_backup`;

export interface StoredList<T> {
  items: T[];
  /** Хотя бы одну запись прочитать не удалось. */
  damaged: boolean;
}

export function parseStoredList<T>(
  raw: string,
  normalize: (value: unknown, idx: number) => T | null
): StoredList<T> {
  try {
    const parsed = safeJsonParse(raw);
    if (!Array.isArray(parsed)) return { items: [], damaged: true };
    const items: T[] = [];
    parsed.forEach((value, idx) => {
      const item = normalize(value, idx);
      if (item !== null) items.push(item);
    });
    return { items, damaged: items.length < parsed.length };
  } catch {
    return { items: [], damaged: true };
  }
}

/** null, если данных ещё нет или хранилище недоступно. */
export function readStoredList<T>(
  key: string,
  normalize: (value: unknown, idx: number) => T | null
): StoredList<T> | null {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return null;
    const list = parseStoredList(raw, normalize);
    // Приложение сразу перезапишет ключ, поэтому исходный текст откладываем.
    if (list.damaged) localStorage.setItem(damagedKey(key), raw);
    return list;
  } catch {
    return null;
  }
}

/** Скачивает хранилище как есть, вместе с отложенными повреждёнными данными. */
export function downloadStorageBackup(): void {
  const dump: Record<string, string | null> = { exportedAt: new Date().toISOString() };
  const keys = [
    PROJECTS_STORAGE_KEY,
    STOCK_STORAGE_KEY,
    damagedKey(PROJECTS_STORAGE_KEY),
    damagedKey(STOCK_STORAGE_KEY),
    'cutcraft_pro_fx_rates_v1',
    'cutcraft_pro_ui_prefs_v1',
  ];
  for (const key of keys) {
    try {
      dump[key] = localStorage.getItem(key);
    } catch {
      dump[key] = null;
    }
  }
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' })
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = `cutcraft-backup-${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
