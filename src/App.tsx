import React, { useEffect, useMemo, useState } from 'react';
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
} from 'lucide-react';
import { DEFAULT_CUTTING, DEFAULT_ECONOMICS, PRESET_PROJECTS } from './data/presets';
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
import { exportProjectJson, formatMoney, formatNum } from './utils/format';
import { STATUS_META, t } from './utils/i18n';

type TabKey = 'projects' | 'cutting' | 'order' | 'economics' | 'proposal';

const PROJECTS_STORAGE_KEY = 'cutcraft_pro_workspace_intl_v3';
const STOCK_STORAGE_KEY = 'cutcraft_pro_stock_intl_v3';

function loadProjects(): ProjectData[] {
  try {
    const raw = localStorage.getItem(PROJECTS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ProjectData[];
      if (Array.isArray(parsed) && parsed.length > 0 && parsed[0].materials) {
        return parsed;
      }
    }
  } catch {
    // ignore
  }
  return structuredClone(PRESET_PROJECTS);
}

function loadStock(): StockRemnant[] {
  try {
    const raw = localStorage.getItem(STOCK_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StockRemnant[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [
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
}

export const App: React.FC = () => {
  const [projects, setProjects] = useState<ProjectData[]>(loadProjects);
  const [activeProjectId, setActiveProjectId] = useState<string>(() => loadProjects()[0].id);
  const [stock, setStock] = useState<StockRemnant[]>(loadStock);
  const [activeTab, setActiveTab] = useState<TabKey>('cutting');
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [lang, setLang] = useState<LanguageCode>('en');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  const [showCabinetModal, setShowCabinetModal] = useState(false);
  const [showCsvModal, setShowCsvModal] = useState(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const project = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? projects[0],
    [projects, activeProjectId]
  );

  useEffect(() => {
    try {
      localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(projects));
    } catch {
      // ignore
    }
  }, [projects]);

  useEffect(() => {
    try {
      localStorage.setItem(STOCK_STORAGE_KEY, JSON.stringify(stock));
    } catch {
      // ignore
    }
  }, [stock]);

  const updateCurrentProject = (updater: (prev: ProjectData) => ProjectData) => {
    setProjects((list) =>
      list.map((p) =>
        p.id === project.id
          ? { ...updater(p), updatedAt: new Date().toISOString().slice(0, 10) }
          : p
      )
    );
  };

  const packing = useMemo(
    () => runPacking(project.materials, project.parts, project.cutting),
    [project.materials, project.parts, project.cutting]
  );

  const economics = useMemo(
    () => calculateEconomics(packing, project.parts, project.hardware, project.economics),
    [packing, project.parts, project.hardware, project.economics]
  );

  const handleCreateProject = () => {
    const id = `proj-${Date.now()}`;
    const num = `NC-2026-${String(Math.floor(1000 + Math.random() * 8999))}`;
    const fresh: ProjectData = {
      id,
      name: `Custom Order ${num}`,
      description: 'Custom millwork project',
      status: 'draft',
      updatedAt: new Date().toISOString().slice(0, 10),
      materials: structuredClone(PRESET_PROJECTS[0].materials),
      parts: [
        {
          id: `p-${Date.now()}`,
          name: 'Cabinet Side Panel',
          materialId: PRESET_PROJECTS[0].materials[0].id,
          width: 720,
          height: 560,
          qty: 4,
          allowRotate: true,
          edges: { top: 'pvc20', bottom: 'pvc04', left: 'pvc04', right: 'none' },
        },
      ],
      hardware: [],
      cutting: { ...DEFAULT_CUTTING },
      economics: { ...DEFAULT_ECONOMICS },
      proposal: {
        ...PRESET_PROJECTS[0].proposal,
        orderNumber: num,
        clientName: 'New Client',
        projectTitle: `Custom Architectural Cabinetry (${num})`,
      },
    };
    setProjects((prev) => [fresh, ...prev]);
    setActiveProjectId(id);
    setActiveTab('order');
  };

  const handleDuplicateProject = (id: string) => {
    const src = projects.find((p) => p.id === id);
    if (!src) return;
    const copy = structuredClone(src);
    copy.id = `proj-${Date.now()}`;
    copy.name = `${src.name} (Copy)`;
    copy.status = 'draft';
    copy.proposal.orderNumber = `${src.proposal.orderNumber}-C`;
    setProjects((prev) => [copy, ...prev]);
    setActiveProjectId(copy.id);
  };

  const handleDeleteProject = (id: string) => {
    if (projects.length <= 1) return;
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
    const today = new Date().toISOString().slice(0, 10);
    const added: StockRemnant[] = [];
    for (const m of packing.byMaterial) {
      const sheetArea = (m.material.width * m.material.height) / 1_000_000;
      const priceM2 = sheetArea > 0 ? m.material.pricePerSheet / sheetArea : 0;
      for (const sh of m.sheets) {
        for (const rem of sh.remnants) {
          added.push({
            id: `rem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            materialCode: m.material.code,
            materialName: m.material.name,
            thickness: m.material.thickness,
            width: rem.width,
            height: rem.height,
            areaM2: rem.areaM2,
            estimatedValueUsd: Math.round(rem.areaM2 * priceM2 * project.economics.remnantValueFactor),
            sourceOrder: project.proposal.orderNumber,
            addedAt: today,
          });
        }
      }
    }
    if (added.length > 0) {
      setStock((prev) => [...added, ...prev]);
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
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as ProjectData;
        if (parsed && Array.isArray(parsed.materials) && Array.isArray(parsed.parts)) {
          const imported: ProjectData = {
            ...parsed,
            id: `imp-${Date.now()}`,
            status: parsed.status ?? 'draft',
            updatedAt: new Date().toISOString().slice(0, 10),
            proposal: {
              ...PRESET_PROJECTS[0].proposal,
              ...parsed.proposal,
              accentColor: parsed.proposal?.accentColor ?? '#d97706',
            },
          };
          setProjects((prev) => [imported, ...prev]);
          setActiveProjectId(imported.id);
        }
      } catch {
        alert('Invalid project JSON file.');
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
            <span className="sidebar-pill">{formatNum(economics.marginPercent, 0)}%</span>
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
              <b>{formatNum(packing.avgUtilizationPercent, 1)}%</b>
            </div>
            <div className="sidebar-kpi-row">
              <span>{t(lang, 'clientPrice')}</span>
              <b>{formatMoney(economics.clientPrice, currency)}</b>
            </div>
            <div className="sidebar-kpi-row">
              <span>{t(lang, 'netProfit')}</span>
              <b style={{ color: economics.netProfit >= 0 ? '#34d399' : '#fb7185' }}>
                {formatMoney(economics.netProfit, currency)}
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
            <button
              className="btn btn-sm"
              onClick={() => setTheme((th) => (th === 'dark' ? 'light' : 'dark'))}
              title="Toggle Dark / Light Theme"
            >
              {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
            </button>

            <div className="segmented" role="group" aria-label="Language">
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

            <div className="segmented" role="group" aria-label="Currency">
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

            <label className="btn btn-sm" style={{ cursor: 'pointer' }} title="Import JSON">
              <Upload size={13} />
              <input
                type="file"
                accept="application/json"
                onChange={handleImportJson}
                style={{ display: 'none' }}
              />
            </label>

            <button className="btn btn-sm" onClick={() => exportProjectJson(project)} title="Backup JSON">
              <Download size={13} />
            </button>

            <button className="btn btn-primary btn-sm" onClick={() => setActiveTab('proposal')}>
              <Printer size={13} /> {t(lang, 'quotePdf')}
            </button>
          </div>
        </header>

        <main className="main-container">
          {activeTab === 'projects' && (
            <ProjectsHub
              projects={projects}
              activeProjectId={project.id}
              stock={stock}
              currency={currency}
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
              onRemoveStockItem={(id) => setStock((prev) => prev.filter((x) => x.id !== id))}
            />
          )}

          {activeTab === 'cutting' && (
            <CuttingMap
              packing={packing}
              settings={project.cutting}
              currency={currency}
              lang={lang}
              onSettingsChange={(cutting) => updateCurrentProject((prev) => ({ ...prev, cutting }))}
            />
          )}

          {activeTab === 'order' && (
            <PartsEditor
              materials={project.materials}
              parts={project.parts}
              hardware={project.hardware}
              currency={currency}
              lang={lang}
              onMaterialsChange={(materials) => updateCurrentProject((prev) => ({ ...prev, materials }))}
              onPartsChange={(parts) => updateCurrentProject((prev) => ({ ...prev, parts }))}
              onHardwareChange={(hardware) => updateCurrentProject((prev) => ({ ...prev, hardware }))}
              onOpenCabinetBuilder={() => setShowCabinetModal(true)}
              onOpenCsvImport={() => setShowCsvModal(true)}
            />
          )}

          {activeTab === 'economics' && (
            <EconomicsDashboard
              settings={project.economics}
              economics={economics}
              packing={packing}
              currency={currency}
              lang={lang}
              onSettingsChange={(economicsSettings) =>
                updateCurrentProject((prev) => ({ ...prev, economics: economicsSettings }))
              }
            />
          )}

          {activeTab === 'proposal' && (
            <ProposalView
              project={project}
              packing={packing}
              economics={economics}
              currency={currency}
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
    </div>
  );
};

export default App;
