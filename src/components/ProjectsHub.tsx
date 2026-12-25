import { stockForProject } from '../utils/normalizeProject';
import React, { useMemo } from 'react';
import {
  Plus,
  Copy,
  Trash2,
  FolderOpen,
  Archive,
  TrendingUp,
  Layers,
  CheckCircle2,
  PackagePlus,
} from 'lucide-react';
import {
  CurrencyCode,
  LanguageCode,
  OrderStatus,
  ProjectData,
  StockRemnant,
} from '../types';
import { runPacking } from '../engine/packer';
import { calculateEconomics } from '../engine/economics';
import { ExchangeRates, formatMoney, formatNum } from '../utils/format';
import { formatArea, formatDim, formatDimPair, UnitSystem } from '../utils/units';
import { STATUS_META, t } from '../utils/i18n';

interface ProjectsHubProps {
  projects: ProjectData[];
  activeProjectId: string;
  stock: StockRemnant[];
  currency: CurrencyCode;
  unit?: UnitSystem;
  rates: ExchangeRates;
  lang: LanguageCode;
  onSelectProject: (id: string) => void;
  onCreateProject: () => void;
  onDuplicateProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onUpdateStatus: (id: string, status: OrderStatus) => void;
  onHarvestRemnants: () => void;
  onRemoveStockItem: (id: string) => void;
}

export const ProjectsHub: React.FC<ProjectsHubProps> = ({
  projects,
  activeProjectId,
  stock,
  currency,
  unit = 'mm',
  rates,
  lang,
  onSelectProject,
  onCreateProject,
  onDuplicateProject,
  onDeleteProject,
  onUpdateStatus,
  onHarvestRemnants,
  onRemoveStockItem,
}) => {
  const fmtMoney = (usd: number) => formatMoney(usd, currency, { rates, lang });

  const projectSummaries = useMemo(
    () =>
      projects.map((proj) => {
        const pack = runPacking(
          proj.materials,
          proj.parts,
          proj.cutting,
          stockForProject(stock, proj.id, proj.proposal.orderNumber, proj.reservedStock)
        );
        const econ = calculateEconomics(pack, proj.parts, proj.hardware, proj.economics);
        return { proj, pack, econ };
      }),
    [projects, stock]
  );

  const totalRevenue = projectSummaries.reduce((s, x) => s + x.econ.clientPrice, 0);
  const totalProfit = projectSummaries.reduce((s, x) => s + x.econ.netProfit, 0);
  const totalStockArea = stock.reduce((s, r) => s + r.areaM2, 0);
  const totalStockValue = stock.reduce((s, r) => s + r.estimatedValueUsd, 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">
            <span>{t(lang, 'activeOrders')}</span>
            <FolderOpen size={16} color="var(--accent)" />
          </div>
          <div className="kpi-value">{projects.length}</div>
          <div className="kpi-sub">{t(lang, 'activeOrdersSub')}</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>{t(lang, 'pipelineRev')}</span>
            <Layers size={16} color="var(--cad-cyan)" />
          </div>
          <div className="kpi-value">{fmtMoney(totalRevenue)}</div>
          <div className="kpi-sub">{t(lang, 'pipelineRevSub')}</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>{t(lang, 'projProfit')}</span>
            <TrendingUp size={16} color="var(--emerald-text)" />
          </div>
          <div className="kpi-value" style={{ color: 'var(--emerald-text)' }}>
            {fmtMoney(totalProfit)}
          </div>
          <div className="kpi-sub mono">
            ROS: {formatNum(totalRevenue > 0 ? (totalProfit / totalRevenue) * 100 : 0, 1, lang)}%
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>{t(lang, 'offcutStock')}</span>
            <Archive size={16} color="var(--accent-text)" />
          </div>
          <div className="kpi-value">{fmtMoney(totalStockValue)}</div>
          <div className="kpi-sub mono">
            {stock.length} {t(lang, 'sheets')} · {formatArea(totalStockArea, unit, lang)}
          </div>
        </div>
      </div>

      <section className="card">
        <div className="card-header">
          <h2 className="card-title">
            <FolderOpen size={17} color="var(--accent)" />
            {t(lang, 'ordersRegistry')}
          </h2>
          <button className="btn btn-primary btn-sm" onClick={onCreateProject}>
            <Plus size={14} /> {t(lang, 'newOrder')}
          </button>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>{t(lang, 'colOrderClient')}</th>
                <th style={{ width: 155 }}>{t(lang, 'colStatus')}</th>
                <th style={{ width: 120, textAlign: 'right' }}>{t(lang, 'colSheetsYield')}</th>
                <th style={{ width: 135, textAlign: 'right' }}>{t(lang, 'clientPrice')}</th>
                <th style={{ width: 155, textAlign: 'right' }}>{t(lang, 'netProfit')}</th>
                <th style={{ width: 160, textAlign: 'right' }}>{t(lang, 'colActions')}</th>
              </tr>
            </thead>
            <tbody>
              {projectSummaries.map(({ proj, pack, econ }) => {
                const isActive = proj.id === activeProjectId;
                const st = STATUS_META[proj.status];
                return (
                  <tr
                    key={proj.id}
                    style={{
                      background: isActive ? 'var(--accent-soft)' : undefined,
                    }}
                  >
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        {isActive && <CheckCircle2 size={15} color="var(--accent)" />}
                        <div>
                          <div style={{ fontWeight: 700, color: 'var(--text-main)' }}>{proj.name}</div>
                          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            #{proj.proposal.orderNumber} · {proj.proposal.clientName} · {proj.updatedAt}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <select
                        className="select"
                        value={proj.status}
                        onChange={(e) => onUpdateStatus(proj.id, e.target.value as OrderStatus)}
                        style={{
                          background: st.bg,
                          color: st.color,
                          borderColor: 'transparent',
                          fontWeight: 700,
                          fontSize: 12,
                          padding: '4px 8px',
                        }}
                      >
                        {(Object.keys(STATUS_META) as OrderStatus[]).map((k) => (
                          <option key={k} value={k}>
                            {STATUS_META[k][lang]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="mono" style={{ textAlign: 'right', fontSize: 12.5 }}>
                      <b>{pack.totalSheets}</b> {t(lang, 'sheets')} · {formatNum(pack.avgUtilizationPercent, 0, lang)}%
                    </td>
                    <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>
                      {fmtMoney(econ.clientPrice)}
                    </td>
                    <td
                      className="mono"
                      style={{
                        textAlign: 'right',
                        fontWeight: 700,
                        color: econ.netProfit >= 0 ? 'var(--emerald-text)' : 'var(--rose-text)',
                      }}
                    >
                      {fmtMoney(econ.netProfit)} ({formatNum(econ.marginPercent, 0, lang)}%)
                    </td>
                    <td>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                        {!isActive && (
                          <button
                            className="btn btn-sm btn-primary"
                            onClick={() => onSelectProject(proj.id)}
                          >
                            {t(lang, 'open')}
                          </button>
                        )}
                        <button
                          className="btn btn-sm"
                          onClick={() => onDuplicateProject(proj.id)}
                          title={t(lang, 'duplicate')}
                          aria-label={`${t(lang, 'duplicate')} ${proj.name}`}
                        >
                          <Copy size={13} />
                        </button>
                        <button
                          className="btn-danger-ghost"
                          onClick={() => onDeleteProject(proj.id)}
                          disabled={projects.length <= 1}
                          title={t(lang, 'delete')}
                          aria-label={`${t(lang, 'delete')} ${proj.name}`}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              <Archive size={17} color="var(--emerald-text)" />
              {t(lang, 'offcutTitle')}
              <span className="nav-tab-badge">{stock.length}</span>
            </h2>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
              {t(lang, 'offcutSub')}
            </div>
          </div>
          <button className="btn btn-emerald btn-sm" onClick={onHarvestRemnants}>
            <PackagePlus size={14} /> {t(lang, 'harvestBtn')}
          </button>
        </div>

        {stock.length > 0 ? (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t(lang, 'colMaterial')}</th>
                  <th>{t(lang, 'colCode')}</th>
                  <th style={{ textAlign: 'right' }}>
                    {unit === 'in' ? t(lang, 'colSize').replace('(mm)', '(in)') : t(lang, 'colSize')}
                  </th>
                  <th style={{ textAlign: 'right' }}>{t(lang, 'colArea')}</th>
                  <th style={{ textAlign: 'right' }}>{t(lang, 'colAssetValue')}</th>
                  <th>{t(lang, 'colSource')}</th>
                  <th style={{ width: 44 }} />
                </tr>
              </thead>
              <tbody>
                {stock.map((item) => (
                  <tr key={item.id}>
                    <td style={{ fontWeight: 600 }}>
                      {item.materialName} ({formatDim(item.thickness, unit, lang)})
                    </td>
                    <td className="mono" style={{ fontSize: 12 }}>
                      {item.materialCode}
                    </td>
                    <td className="mono" style={{ textAlign: 'right', fontWeight: 600 }}>
                      {formatDimPair(item.width, item.height, unit, lang)}
                    </td>
                    <td className="mono" style={{ textAlign: 'right' }}>
                      {formatArea(item.areaM2, unit, lang)}
                    </td>
                    <td
                      className="mono"
                      style={{ textAlign: 'right', color: 'var(--emerald-text)', fontWeight: 700 }}
                    >
                      {fmtMoney(item.estimatedValueUsd)}
                    </td>
                    <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {item.sourceOrder} · {item.addedAt}
                    </td>
                    <td>
                      <button
                        className="btn-danger-ghost"
                        onClick={() => onRemoveStockItem(item.id)}
                        title={t(lang, 'delete')}
                        aria-label={`${t(lang, 'delete')} ${item.materialCode}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="card-body" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 32 }}>
            {t(lang, 'emptyStock')}
          </div>
        )}
      </section>
    </div>
  );
};
