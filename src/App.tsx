import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Layers,
  FolderKanban,
  Scissors,
  LayoutGrid,
  BarChart3,
  FileCheck2,
  Box,
  Download,
  Upload,
  Printer,
  Sun,
  Moon,
  AlertTriangle,
  X,
  Undo2,
  Redo2,
} from 'lucide-react';
import { FIRST_DEMO_ID, PRESET_PROJECTS } from './data/presets';
import { runPacking } from './engine/packer';
import { calculateEconomics } from './engine/economics';
import {
  CurrencyCode,
  HardwareItem,
  LanguageCode,
  OrderStatus,
  PartItem,
  ProjectData,
  StockRemnant,
} from './types';
import { ProjectsHub } from './components/ProjectsHub';
import { PartsEditor } from './components/PartsEditor';
import { CuttingMap } from './components/CuttingMap';
import { EconomicsDashboard } from './components/EconomicsDashboard';
import { ProposalView } from './components/ProposalView';
import { CabinetBuilderModal } from './components/CabinetBuilderModal';
import { CsvImportModal } from './components/CsvImportModal';
import {
  ExchangeRates,
  exportProjectJson,
  formatMoney,
  formatNum,
  loadExchangeRates,
  saveExchangeRates,
} from './utils/format';
import { UnitSystem } from './utils/units';
import { STATUS_META, t } from './utils/i18n';
import {
  addMissingStock,
  createNewProject,
  getLocalIsoDate,
  getNextOrderNumber,
  mergeHarvestedRemnants,
  normalizeProject,
  normalizeStockRemnant,
  stockForProject,
} from './utils/normalizeProject';
import { exceedsImportLimits, safeJsonParse, SECURITY_LIMITS } from './utils/security';

import {
  PROJECTS_STORAGE_KEY,
  STOCK_STORAGE_KEY,
  downloadStorageBackup,
  parseStoredList,
  readStoredList,
} from './utils/storage';

type TabKey = 'projects' | 'cutting' | 'order' | 'economics' | 'proposal';

interface ToastState {
  message: string;
  tone?: 'info' | 'error';
  onUndo?: () => void;
}

const UI_PREFS_STORAGE_KEY = 'cutcraft_pro_ui_prefs_v1';

interface UiPrefs {
  lang: LanguageCode;
  currency: CurrencyCode;
  unit: UnitSystem;
  theme: 'dark' | 'light';
  activeProjectId?: string;
  activeTab: TabKey;
}

function loadUiPrefs(): UiPrefs {
  const defaults: UiPrefs = {
    lang: 'en',
    currency: 'USD',
    unit: 'mm',
    theme: 'dark',
    activeTab: 'cutting',
  };
  try {
    const raw = localStorage.getItem(UI_PREFS_STORAGE_KEY);
    if (!raw) return defaults;
    const p = safeJsonParse(raw) as Record<string, unknown>;
    const lang: LanguageCode =
      typeof p?.lang === 'string' && ['en', 'de', 'es', 'fr'].includes(p.lang)
        ? (p.lang as LanguageCode)
        : 'en';
    const currency: CurrencyCode =
      typeof p?.currency === 'string' && ['USD', 'EUR', 'GBP'].includes(p.currency)
        ? (p.currency as CurrencyCode)
        : 'USD';
    const unit: UnitSystem = p?.unit === 'in' ? 'in' : 'mm';
    const theme: 'dark' | 'light' = p?.theme === 'light' ? 'light' : 'dark';
    const activeTab: TabKey =
      typeof p?.activeTab === 'string' &&
      ['projects', 'cutting', 'order', 'economics', 'proposal'].includes(p.activeTab)
        ? (p.activeTab as TabKey)
        : 'cutting';
    const activeProjectId = typeof p?.activeProjectId === 'string' ? p.activeProjectId : undefined;
    return { lang, currency, unit, theme, activeTab, activeProjectId };
  } catch {
    return defaults;
  }
}

const INITIAL_STOCK: StockRemnant[] = [
  {
    id: 'st-init-1',
    materialCode: 'H1180 ST37',
    materialName: 'Egger MFC 16mm — Halifax Oak Natural',
    thickness: 16,
    width: 1420,
    height: 890,
    areaM2: 1.26,
    estimatedValueUsd: 11,
    sourceOrder: 'NC-2026-0391',
    addedAt: '2026-12-18',
  },
];

function loadWorkspace(): { projects: ProjectData[]; stock: StockRemnant[]; damaged: boolean } {
  const projects = readStoredList(PROJECTS_STORAGE_KEY, (v) => normalizeProject(v));
  const stock = readStoredList(STOCK_STORAGE_KEY, normalizeStockRemnant);
  return {
    projects: projects?.items.length ? projects.items : structuredClone(PRESET_PROJECTS),
    stock: stock ? stock.items : INITIAL_STOCK,
    damaged: Boolean(projects?.damaged || stock?.damaged),
  };
}

export const App: React.FC = () => {
  const [initialWorkspace] = useState(loadWorkspace);
  const initialProjects = initialWorkspace.projects;
  const initialPrefs = useMemo(() => loadUiPrefs(), []);

  const [projects, setProjects] = useState<ProjectData[]>(initialProjects);
  const [activeProjectId, setActiveProjectId] = useState<string>(() => {
    if (
      initialPrefs.activeProjectId &&
      initialProjects.some((p) => p.id === initialPrefs.activeProjectId)
    ) {
      return initialPrefs.activeProjectId;
    }
    return (initialProjects.find((p) => p.id === FIRST_DEMO_ID) ?? initialProjects[0]).id;
  });
  const [stock, setStock] = useState<StockRemnant[]>(initialWorkspace.stock);
  const [activeTab, setActiveTab] = useState<TabKey>(initialPrefs.activeTab);
  const [currency, setCurrency] = useState<CurrencyCode>(initialPrefs.currency);
  const [unit, setUnit] = useState<UnitSystem>(initialPrefs.unit);
  const [rates, setRates] = useState<ExchangeRates>(loadExchangeRates);
  const [lang, setLang] = useState<LanguageCode>(initialPrefs.lang);
  const [theme, setTheme] = useState<'dark' | 'light'>(initialPrefs.theme);
  const [baseScenario, setBaseScenario] = useState<{ markupPercent: number; discountPercent: number }>(() => {
    const first =
      initialProjects.find((p) => p.id === activeProjectId) ?? initialProjects[0];
    return {
      markupPercent: first.economics.markupPercent,
      discountPercent: first.economics.discountPercent,
    };
  });

  const [showCabinetModal, setShowCabinetModal] = useState(false);
  const [showCsvModal, setShowCsvModal] = useState(false);
  const [showDamagedNotice, setShowDamagedNotice] = useState(initialWorkspace.damaged);
  const [storageWarning, setStorageWarning] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [history, setHistory] = useState<{ past: ProjectData[]; future: ProjectData[] }>({
    past: [],
    future: [],
  });

  const showToast = useCallback((next: ToastState) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast(next);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 6000);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    try {
      const prefs: UiPrefs = { lang, currency, unit, theme, activeProjectId, activeTab };
      localStorage.setItem(UI_PREFS_STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // ignore
    }
  }, [lang, currency, unit, theme, activeProjectId, activeTab]);

  const project = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? projects[0],
    [projects, activeProjectId]
  );

  useEffect(() => {
    setBaseScenario({
      markupPercent: project.economics.markupPercent,
      discountPercent: project.economics.discountPercent,
    });
    setHistory({ past: [], future: [] });
  }, [project.id]);

  const handleRatesChange = (next: ExchangeRates) => {
    setRates(next);
    saveExchangeRates(next);
  };

  useEffect(() => {
    try {
      localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(projects));
      setStorageWarning(false);
    } catch {
      setStorageWarning(true);
    }
  }, [projects]);

  useEffect(() => {
    try {
      localStorage.setItem(STOCK_STORAGE_KEY, JSON.stringify(stock));
    } catch {
      setStorageWarning(true);
    }
  }, [stock]);

  const projectRef = useRef(project);
  projectRef.current = project;

  // Две вкладки не должны затирать правки друг друга
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.newValue === null) return;
      if (e.key === PROJECTS_STORAGE_KEY) {
        const { items, damaged } = parseStoredList(e.newValue, (v) => normalizeProject(v));
        if (!damaged && items.length > 0) setProjects(items);
      } else if (e.key === STOCK_STORAGE_KEY) {
        const { items, damaged } = parseStoredList(e.newValue, normalizeStockRemnant);
        if (!damaged) setStock(items);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const updateCurrentProject = useCallback(
    (updater: (prev: ProjectData) => ProjectData) => {
      const current = projectRef.current;
      // Отмена из уведомления может прийти, когда уже открыт другой заказ
      if (current.id === project.id) {
        setHistory((h) => ({
          past: h.past[h.past.length - 1] === current ? h.past : [...h.past.slice(-39), current],
          future: [],
        }));
      }
      setProjects((list) =>
        list.map((p) =>
          p.id === project.id ? { ...updater(p), updatedAt: getLocalIsoDate() } : p
        )
      );
    },
    [project.id]
  );

  // Статус и списанные остатки меняются вне истории, поэтому отмена их не трогает
  const restoreSnapshot = useCallback((snapshot: ProjectData) => {
    setProjects((list) =>
      list.map((p) =>
        p.id === snapshot.id
          ? { ...snapshot, status: p.status, reservedStock: p.reservedStock }
          : p
      )
    );
  }, []);

  const handleUndo = useCallback(() => {
    setHistory((h) => {
      if (h.past.length === 0) return h;
      const previous = h.past[h.past.length - 1];
      const nextPast = h.past.slice(0, -1);
      restoreSnapshot(previous);
      return { past: nextPast, future: [project, ...h.future.slice(0, 39)] };
    });
  }, [project, restoreSnapshot]);

  const handleRedo = useCallback(() => {
    setHistory((h) => {
      if (h.future.length === 0) return h;
      const next = h.future[0];
      const nextFuture = h.future.slice(1);
      restoreSnapshot(next);
      return { past: [...h.past.slice(-39), project], future: nextFuture };
    });
  }, [project, restoreSnapshot]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        exportProjectJson(project);
        showToast({ message: t(lang, 'backupSaved') });
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, project, lang]);

  const availableStock = useMemo(
    () => stockForProject(stock, project.id, project.proposal.orderNumber, project.reservedStock),
    [stock, project.id, project.proposal.orderNumber, project.reservedStock]
  );

  const packing = useMemo(
    () => runPacking(project.materials, project.parts, project.cutting, availableStock),
    [project.materials, project.parts, project.cutting, availableStock]
  );

  const reservedStock = project.reservedStock ?? [];
  const stockToDeduct = stock.filter((r) => packing.usedStockIds.includes(r.id));
  const stockToReturn = reservedStock.filter((r) => !packing.usedStockIds.includes(r.id));

  /** Переносит остатки со склада в заказ: раскрой и цена после списания не меняются. */
  const reserveStock = (projectId: string, items: StockRemnant[]) => {
    const ids = new Set(items.map((r) => r.id));
    setStock((list) => list.filter((r) => !ids.has(r.id)));
    setProjects((list) =>
      list.map((p) =>
        p.id === projectId
          ? { ...p, reservedStock: addMissingStock(p.reservedStock ?? [], items) }
          : p
      )
    );
  };

  const returnStock = (projectId: string, items: StockRemnant[]) => {
    const ids = new Set(items.map((r) => r.id));
    setStock((list) => addMissingStock(list, items));
    setProjects((list) =>
      list.map((p) =>
        p.id === projectId
          ? { ...p, reservedStock: (p.reservedStock ?? []).filter((r) => !ids.has(r.id)) }
          : p
      )
    );
  };

  const economics = useMemo(
    () =>
      calculateEconomics(
        packing,
        project.parts,
        project.hardware,
        project.economics,
        baseScenario
      ),
    [packing, project.parts, project.hardware, project.economics, baseScenario]
  );

  const handleCreateProject = () => {
    const fresh = createNewProject(projects, project.proposal);
    setProjects((prev) => [fresh, ...prev]);
    setActiveProjectId(fresh.id);
    setActiveTab('order');
  };

  const handleDuplicateProject = (id: string) => {
    const src = projects.find((p) => p.id === id);
    if (!src) return;
    const copy = structuredClone(src);
    copy.id = `proj-${Date.now()}`;
    copy.name = `${src.name} (Copy)`;
    copy.status = 'draft';
    delete copy.reservedStock;
    copy.updatedAt = getLocalIsoDate();
    copy.proposal.orderNumber = getNextOrderNumber(projects);
    setProjects((prev) => [copy, ...prev]);
    setActiveProjectId(copy.id);
  };

  const handleDeleteProject = (id: string) => {
    if (projects.length <= 1) return;
    const target = projects.find((p) => p.id === id);
    if (!target) return;
    const ok = window.confirm(
      `${t(lang, 'confirmDeleteProject')} (${target.name} · ${target.parts.length} ${t(lang, 'partRows')})`
    );
    if (!ok) return;
    const next = projects.filter((p) => p.id !== id);
    setProjects(next);
    if (activeProjectId === id) {
      setActiveProjectId(next[0].id);
    }
  };

  const handleUpdateStatus = (id: string, status: OrderStatus) => {
    setProjects((prev) => prev.map((p) => (p.id === id ? { ...p, status } : p)));
  };

  const handleHarvestRemnants = () => {
    const today = getLocalIsoDate();
    const added: StockRemnant[] = [];
    let undeducted = 0;
    const reservedIds = new Set(projects.flatMap((p) => p.reservedStock ?? []).map((r) => r.id));
    const copies = new Map<string, number>();
    for (const m of packing.byMaterial) {
      const sheetArea = (m.material.width * m.material.height) / 1_000_000;
      const priceM2 = sheetArea > 0 ? m.material.pricePerSheet / sheetArea : 0;
      for (const sh of m.sheets) {
        // Кусок ещё числится на складе целиком, его обрезок добавлять рано
        if (sh.isFromStock && stock.some((r) => r.id === sh.stockRemnantId)) {
          undeducted += sh.remnants.length;
          continue;
        }
        for (const rem of sh.remnants) {
          // Постоянный id: обрезок, уже занятый другим заказом, второй раз на склад не попадёт
          const key = `rem-${project.id}-${m.material.id}-${rem.width}x${rem.height}`;
          const copy = (copies.get(key) ?? 0) + 1;
          copies.set(key, copy);
          const id = `${key}-${copy}`;
          if (reservedIds.has(id)) continue;
          added.push({
            id,
            materialCode: m.material.code,
            materialName: m.material.name,
            thickness: m.material.thickness,
            width: rem.width,
            height: rem.height,
            areaM2: rem.areaM2,
            estimatedValueUsd: Math.round(rem.areaM2 * priceM2 * project.economics.remnantValueFactor),
            sourceOrder: project.proposal.orderNumber,
            sourceProjectId: project.id,
            addedAt: today,
          });
        }
      }
    }
    setStock((prev) =>
      mergeHarvestedRemnants(prev, added, project.id, project.proposal.orderNumber)
    );
    if (undeducted > 0) {
      showToast({ message: t(lang, 'harvestDeductFirst') });
      return;
    }
    if (added.length === 0) {
      showToast({ message: t(lang, 'harvestEmptyMsg') });
      return;
    }
    showToast({ message: `${t(lang, 'harvestedMsg')}: ${added.length} ${t(lang, 'sheets')}` });
  };

  const handleRemoveStockItem = (id: string) => {
    const index = stock.findIndex((x) => x.id === id);
    const target = stock[index];
    setStock((list) => list.filter((x) => x.id !== id));
    if (target) {
      showToast({
        message: `${t(lang, 'deletedItem')}: ${target.materialCode} ${target.width}×${target.height}`,
        onUndo: () => setStock((list) => [...list.slice(0, index), target, ...list.slice(index)]),
      });
    }
  };

  const handleAddGeneratedModule = (newParts: PartItem[], newHardware: HardwareItem[]) => {
    updateCurrentProject((prev) => ({
      ...prev,
      parts: [...prev.parts, ...newParts],
      hardware: [...prev.hardware, ...newHardware],
    }));
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > SECURITY_LIMITS.maxImportFileBytes) {
      showToast({ message: t(lang, 'fileTooLarge'), tone: 'error' });
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = safeJsonParse(String(reader.result));
        const normalized = normalizeProject(parsed, project.proposal);
        if (!normalized) {
          showToast({ message: t(lang, 'importError'), tone: 'error' });
          return;
        }
        if (exceedsImportLimits(normalized)) {
          showToast({ message: t(lang, 'importTooLarge'), tone: 'error' });
          return;
        }
        // Те же остатки уже могут числиться на складе или за исходным заказом
        const known = new Set(
          [...stock, ...projects.flatMap((p) => p.reservedStock ?? [])].map((r) => r.id)
        );
        const imported: ProjectData = {
          ...normalized,
          reservedStock: normalized.reservedStock?.filter((r) => !known.has(r.id)),
          id: `imp-${Date.now()}`,
          updatedAt: getLocalIsoDate(),
          proposal: {
            ...normalized.proposal,
            orderNumber: normalized.proposal.orderNumber || getNextOrderNumber(projects),
          },
        };
        setProjects((prev) => [imported, ...prev]);
        setActiveProjectId(imported.id);
        showToast({ message: `${t(lang, 'importSuccess')}: ${imported.name}` });
      } catch {
        showToast({ message: t(lang, 'importError'), tone: 'error' });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const stMeta = STATUS_META[project.status];

  return (
    <div className="app-shell">
      <aside className="sidebar no-print">
        <div className="sidebar-brand">
          <div className="brand-icon">
            <Layers size={19} strokeWidth={2.3} />
          </div>
          <div>
            <div className="brand-title">
              CutCraft <span className="brand-badge">PRO</span>
            </div>
            <div className="brand-sub">{t(lang, 'brandSub')}</div>
          </div>
        </div>

        <nav className="sidebar-nav">
          <div className="sidebar-section-label">{t(lang, 'secProduction')}</div>

          <button
            className={`sidebar-item ${activeTab === 'projects' ? 'active' : ''}`}
            onClick={() => setActiveTab('projects')}
          >
            <span className="sidebar-item-left">
              <FolderKanban size={16} />
              {t(lang, 'navProjects')}
            </span>
            <span className="sidebar-pill">{projects.length}</span>
          </button>

          <button
            className={`sidebar-item ${activeTab === 'cutting' ? 'active' : ''}`}
            onClick={() => setActiveTab('cutting')}
          >
            <span className="sidebar-item-left">
              <Scissors size={16} />
              {t(lang, 'navCutting')}
            </span>
            <span className="sidebar-pill">
              {packing.totalSheets} {t(lang, 'sheets')}
            </span>
          </button>

          <button
            className={`sidebar-item ${activeTab === 'order' ? 'active' : ''}`}
            onClick={() => setActiveTab('order')}
          >
            <span className="sidebar-item-left">
              <LayoutGrid size={16} />
              {t(lang, 'navOrder')}
            </span>
            <span className="sidebar-pill">
              {packing.totalPartsPlaced} {t(lang, 'parts')}
            </span>
          </button>

          <div className="sidebar-section-label">{t(lang, 'secFinance')}</div>

          <button
            className={`sidebar-item ${activeTab === 'economics' ? 'active' : ''}`}
            onClick={() => setActiveTab('economics')}
          >
            <span className="sidebar-item-left">
              <BarChart3 size={16} />
              {t(lang, 'navEconomics')}
            </span>
            <span className="sidebar-pill">{formatNum(economics.marginPercent, 0, lang)}%</span>
          </button>

          <button
            className={`sidebar-item ${activeTab === 'proposal' ? 'active' : ''}`}
            onClick={() => setActiveTab('proposal')}
          >
            <span className="sidebar-item-left">
              <FileCheck2 size={16} />
              {t(lang, 'navDocs')}
            </span>
            <span className="sidebar-pill">PDF</span>
          </button>

          <div className="sidebar-section-label">{t(lang, 'secTools')}</div>

          <button className="sidebar-cta" onClick={() => setShowCabinetModal(true)}>
            <span className="sidebar-item-left">
              <Box size={16} />
              {t(lang, 'cabinetBuilder')}
            </span>
            <span className="sidebar-pill" style={{ background: 'rgba(245,158,11,0.22)', color: '#fcd34d' }}>
              3D
            </span>
          </button>
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-kpi-box">
            <div className="sidebar-kpi-row">
              <span>{t(lang, 'utilization')}</span>
              <b>{formatNum(packing.avgUtilizationPercent, 1, lang)}%</b>
            </div>
            <div className="sidebar-kpi-row">
              <span>{t(lang, 'clientPrice')}</span>
              <b>{formatMoney(economics.clientPrice, currency, { rates, lang })}</b>
            </div>
            <div className="sidebar-kpi-row">
              <span>{t(lang, 'netProfit')}</span>
              <b style={{ color: economics.netProfit >= 0 ? '#34d399' : '#fb7185' }}>
                {formatMoney(economics.netProfit, currency, { rates, lang })}
              </b>
            </div>
          </div>
        </div>
      </aside>

      <div className="content-column">
        <header className="topbar no-print">
          <div className="topbar-left">
            <select
              className="topbar-project-select"
              title={project.name}
              value={project.id}
              onChange={(e) => setActiveProjectId(e.target.value)}
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>

            <span className="badge-tag" style={{ background: stMeta.bg, color: stMeta.color }}>
              {stMeta[lang]}
            </span>

            <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              #{project.proposal.orderNumber}
            </span>
          </div>

          <div className="topbar-right">
            <div className="segmented" role="group" aria-label={t(lang, 'historyLabel')}>
              <button
                className="segmented-btn"
                onClick={handleUndo}
                disabled={history.past.length === 0}
                title={`${t(lang, 'undo')} (Ctrl+Z)`}
                aria-label={t(lang, 'undo')}
                style={{ opacity: history.past.length === 0 ? 0.35 : 1 }}
              >
                <Undo2 size={13} />
              </button>
              <button
                className="segmented-btn"
                onClick={handleRedo}
                disabled={history.future.length === 0}
                title={`${t(lang, 'redo')} (Ctrl+Shift+Z)`}
                aria-label={t(lang, 'redo')}
                style={{ opacity: history.future.length === 0 ? 0.35 : 1 }}
              >
                <Redo2 size={13} />
              </button>
            </div>

            <button
              className="btn btn-sm"
              onClick={() => setTheme((th) => (th === 'dark' ? 'light' : 'dark'))}
              title={t(lang, 'toggleTheme')}
              aria-label={t(lang, 'toggleTheme')}
            >
              {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
            </button>

            <div className="segmented" role="group" aria-label={t(lang, 'languageLabel')}>
              {(['en', 'de', 'es', 'fr'] as LanguageCode[]).map((l) => (
                <button
                  key={l}
                  className={`segmented-btn ${lang === l ? 'active' : ''}`}
                  onClick={() => setLang(l)}
                >
                  {l.toUpperCase()}
                </button>
              ))}
            </div>

            <div className="segmented" role="group" aria-label={t(lang, 'unitsLabel')}>
              {(['mm', 'in'] as UnitSystem[]).map((u) => (
                <button
                  key={u}
                  className={`segmented-btn ${unit === u ? 'active' : ''}`}
                  onClick={() => setUnit(u)}
                >
                  {u.toUpperCase()}
                </button>
              ))}
            </div>

            <div className="segmented" role="group" aria-label={t(lang, 'currencyLabel')}>
              {(['USD', 'EUR', 'GBP'] as CurrencyCode[]).map((c) => (
                <button
                  key={c}
                  className={`segmented-btn ${currency === c ? 'active' : ''}`}
                  onClick={() => setCurrency(c)}
                >
                  {c === 'USD' ? '$' : c === 'EUR' ? '€' : '£'}
                </button>
              ))}
            </div>

            <label className="btn btn-sm" style={{ cursor: 'pointer' }} title={t(lang, 'importJson')}>
              <Upload size={13} />
              <input
                type="file"
                accept="application/json"
                onChange={handleImportJson}
                style={{ display: 'none' }}
              />
            </label>

            <button
              className="btn btn-sm"
              onClick={() => exportProjectJson(project)}
              title={t(lang, 'backupJson')}
              aria-label={t(lang, 'backupJson')}
            >
              <Download size={13} />
            </button>

            <button className="btn btn-primary btn-sm" onClick={() => setActiveTab('proposal')}>
              <Printer size={13} /> {t(lang, 'quotePdf')}
            </button>
          </div>
        </header>

        <main className="main-container">
          {showDamagedNotice && (
            <div className="alert-banner no-print" role="alert">
              <AlertTriangle size={18} style={{ flexShrink: 0 }} />
              <span style={{ flex: 1 }}>{t(lang, 'damagedDataWarning')}</span>
              <button className="btn btn-sm" onClick={downloadStorageBackup}>
                <Download size={13} /> {t(lang, 'downloadBackup')}
              </button>
              <button
                className="btn-danger-ghost"
                onClick={() => setShowDamagedNotice(false)}
                aria-label={t(lang, 'close')}
              >
                <X size={14} />
              </button>
            </div>
          )}

          {storageWarning && (
            <div className="alert-banner no-print" role="alert">
              <AlertTriangle size={18} />
              <span>{t(lang, 'storageWarning')}</span>
            </div>
          )}

          {activeTab === 'projects' && (
            <ProjectsHub
              projects={projects}
              activeProjectId={project.id}
              stock={stock}
              currency={currency}
              unit={unit}
              rates={rates}
              lang={lang}
              onSelectProject={(id) => {
                setActiveProjectId(id);
                setActiveTab('cutting');
              }}
              onCreateProject={handleCreateProject}
              onDuplicateProject={handleDuplicateProject}
              onDeleteProject={handleDeleteProject}
              onUpdateStatus={handleUpdateStatus}
              onHarvestRemnants={handleHarvestRemnants}
              onRemoveStockItem={handleRemoveStockItem}
            />
          )}

          {activeTab === 'cutting' && (
            <CuttingMap
              projectId={project.id}
              orderNumber={project.proposal.orderNumber}
              packing={packing}
              settings={project.cutting}
              currency={currency}
              unit={unit}
              rates={rates}
              lang={lang}
              onSettingsChange={(cutting) => updateCurrentProject((prev) => ({ ...prev, cutting }))}
              stockToDeduct={stockToDeduct.length}
              stockToReturn={stockToReturn.length}
              onDeductStock={() => {
                reserveStock(project.id, stockToDeduct);
                showToast({
                  message: `${t(lang, 'deductedStockMsg')}: ${stockToDeduct.length}`,
                  onUndo: () => returnStock(project.id, stockToDeduct),
                });
              }}
              onReturnStock={() => {
                returnStock(project.id, stockToReturn);
                showToast({ message: `${t(lang, 'returnedStockMsg')}: ${stockToReturn.length}` });
              }}
            />
          )}

          {activeTab === 'order' && (
            <PartsEditor
              materials={project.materials}
              parts={project.parts}
              hardware={project.hardware}
              currency={currency}
              unit={unit}
              rates={rates}
              lang={lang}
              onMaterialsChange={(materials) => updateCurrentProject((prev) => ({ ...prev, materials }))}
              onPartsChange={(parts) => updateCurrentProject((prev) => ({ ...prev, parts }))}
              onHardwareChange={(hardware) => updateCurrentProject((prev) => ({ ...prev, hardware }))}
              onProjectChange={updateCurrentProject}
              onOpenCabinetBuilder={() => setShowCabinetModal(true)}
              onOpenCsvImport={() => setShowCsvModal(true)}
              onNotifyUndo={(message, onUndo) => showToast({ message, onUndo })}
            />
          )}

          {activeTab === 'economics' && (
            <EconomicsDashboard
              settings={project.economics}
              economics={economics}
              packing={packing}
              currency={currency}
              unit={unit}
              rates={rates}
              lang={lang}
              baseScenario={baseScenario}
              onSettingsChange={(economicsSettings, updateBase) => {
                if (updateBase) {
                  setBaseScenario({
                    markupPercent: economicsSettings.markupPercent,
                    discountPercent: economicsSettings.discountPercent,
                  });
                }
                updateCurrentProject((prev) => ({ ...prev, economics: economicsSettings }));
              }}
              onResetScenario={() =>
                updateCurrentProject((prev) => ({
                  ...prev,
                  economics: {
                    ...prev.economics,
                    markupPercent: baseScenario.markupPercent,
                    discountPercent: baseScenario.discountPercent,
                  },
                }))
              }
              onRatesChange={handleRatesChange}
            />
          )}

          {activeTab === 'proposal' && (
            <ProposalView
              project={project}
              packing={packing}
              economics={economics}
              currency={currency}
              unit={unit}
              rates={rates}
              lang={lang}
              onProposalChange={(proposal) => updateCurrentProject((prev) => ({ ...prev, proposal }))}
            />
          )}
        </main>
      </div>

      {showCabinetModal && (
        <CabinetBuilderModal
          materials={project.materials}
          lang={lang}
          unit={unit}
          onClose={() => setShowCabinetModal(false)}
          onAddModule={handleAddGeneratedModule}
        />
      )}

      {showCsvModal && (
        <CsvImportModal
          materials={project.materials}
          lang={lang}
          onClose={() => setShowCsvModal(false)}
          onImportParts={(importedParts) =>
            updateCurrentProject((prev) => ({ ...prev, parts: [...prev.parts, ...importedParts] }))
          }
        />
      )}

      {toast && (
        <div
          className={`toast-bar no-print ${toast.tone === 'error' ? 'toast-error' : ''}`}
          role="status"
          aria-live="polite"
        >
          <span>{toast.message}</span>
          {toast.onUndo && (
            <button
              className="btn btn-sm btn-primary"
              onClick={() => {
                toast.onUndo?.();
                setToast(null);
              }}
            >
              {t(lang, 'undo')}
            </button>
          )}
          <button
            className="btn-danger-ghost"
            onClick={() => setToast(null)}
            aria-label={t(lang, 'close')}
          >
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
};

export default App;
