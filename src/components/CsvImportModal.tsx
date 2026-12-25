import React, { useState } from 'react';
import { FileSpreadsheet, X, Upload } from 'lucide-react';
import { LanguageCode, MaterialSheet, PartItem } from '../types';
import { t } from '../utils/i18n';

interface CsvImportModalProps {
  materials: MaterialSheet[];
  lang: LanguageCode;
  onClose: () => void;
  onImportParts: (parts: PartItem[]) => void;
}

const SAMPLE_CSV = `Tall Cabinet Side; 2100; 580; 2
Adjustable Shelf; 768; 540; 5
Hinged Door Front; 2096; 396; 2
Front Toe-Kick; 768; 100; 1`;

export const CsvImportModal: React.FC<CsvImportModalProps> = ({
  materials,
  lang,
  onClose,
  onImportParts,
}) => {
  const [rawText, setRawText] = useState<string>(SAMPLE_CSV);
  const [targetMatId, setTargetMatId] = useState<string>(materials[0]?.id ?? '');
  const [defaultEdge, setDefaultEdge] = useState<'none' | 'pvc04' | 'pvc20'>('pvc20');

  const parseLines = (): PartItem[] => {
    const lines = rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const result: PartItem[] = [];

    lines.forEach((line, idx) => {
      const cols = line.split(/[;,\t]+/).map((c) => c.trim());
      if (cols.length < 3) return;
      const name = cols[0] || `Part #${idx + 1}`;
      const width = Number(cols[1]);
      const height = Number(cols[2]);
      const qty = Math.max(1, Number(cols[3]) || 1);
      if (!Number.isFinite(width) || !Number.isFinite(height) || width < 20 || height < 20) return;

      result.push({
        id: `csv-${Date.now()}-${idx}`,
        name,
        materialId: targetMatId,
        width: Math.round(width),
        height: Math.round(height),
        qty: Math.round(qty),
        allowRotate: true,
        edges: { top: defaultEdge, bottom: 'none', left: 'none', right: 'none' },
      });
    });
    return result;
  };

  const parsed = parseLines();

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 620 }}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <FileSpreadsheet size={20} color="var(--accent)" />
            <div>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{t(lang, 'csvTitle')}</h3>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t(lang, 'csvSub')}</div>
            </div>
          </div>
          <button className="btn-danger-ghost" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="grid-2" style={{ gap: 12 }}>
            <div className="form-field">
              <label className="form-label">{t(lang, 'colMaterial')}</label>
              <select
                className="select"
                value={targetMatId}
                onChange={(e) => setTargetMatId(e.target.value)}
              >
                {materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label className="form-label">Default Front Edge</label>
              <select
                className="select"
                value={defaultEdge}
                onChange={(e) => setDefaultEdge(e.target.value as 'none' | 'pvc04' | 'pvc20')}
              >
                <option value="pvc20">PVC/ABS 2.0 mm (1 side)</option>
                <option value="pvc04">PVC/ABS 0.4 mm (1 side)</option>
                <option value="none">None</option>
              </select>
            </div>
          </div>

          <div className="form-field">
            <label className="form-label">CSV / TSV Data (semicolon, comma, or Excel Tab)</label>
            <textarea
              className="input"
              rows={7}
              style={{ fontFamily: 'var(--font-mono)', fontSize: 12.5 }}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
            />
          </div>

          <div
            style={{
              fontSize: 12.5,
              color: parsed.length > 0 ? 'var(--emerald-text)' : 'var(--rose-text)',
              fontWeight: 600,
            }}
          >
            Parsed lines: {parsed.length} ({parsed.reduce((s, p) => s + p.qty, 0)} {t(lang, 'parts')})
          </div>
        </div>

        <div className="modal-footer">
          <button className="btn" onClick={onClose}>
            {t(lang, 'cancel')}
          </button>
          <button
            className="btn btn-primary"
            disabled={parsed.length === 0}
            onClick={() => {
              onImportParts(parsed);
              onClose();
            }}
          >
            <Upload size={14} /> {t(lang, 'csvImportBtn')} ({parsed.length})
          </button>
        </div>
      </div>
    </div>
  );
};
