import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileSpreadsheet, X, Upload, FileUp } from 'lucide-react';
import { EdgeType, LanguageCode, MaterialSheet, PartItem } from '../types';
import { CsvSkippedRow, parsePartsCsv } from '../utils/csv';
import { SECURITY_LIMITS } from '../utils/security';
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
  const [defaultEdge, setDefaultEdge] = useState<EdgeType>('pvc20');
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

  const { parts: parsed, skipped } = useMemo(
    () => parsePartsCsv(rawText, materials, targetMatId, defaultEdge),
    [rawText, materials, targetMatId, defaultEdge]
  );

  const [fileError, setFileError] = useState<string | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > SECURITY_LIMITS.maxImportFileBytes) {
      setFileError(t(lang, 'fileTooLarge'));
      e.target.value = '';
      return;
    }
    setFileError(null);
    const reader = new FileReader();
    reader.onload = () => {
      setRawText(String(reader.result ?? ''));
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const skipReasonText = (reason: CsvSkippedRow['reason']) => {
    if (reason === 'limit') return t(lang, 'skipReasonLimit');
    if (reason === 'columns') return t(lang, 'skipReasonColumns');
    if (reason === 'dimensions') return t(lang, 'skipReasonDimensions');
    return t(lang, 'skipReasonQty');
  };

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
        className="modal-box"
        role="dialog"
        aria-modal="true"
        aria-label={t(lang, 'csvTitle')}
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: 640, outline: 'none' }}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <FileSpreadsheet size={20} color="var(--accent)" />
            <div>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{t(lang, 'csvTitle')}</h3>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t(lang, 'csvSub')}</div>
            </div>
          </div>
          <button className="btn-danger-ghost" onClick={onClose} aria-label={t(lang, 'close')}>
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
              <label className="form-label" htmlFor="csv-edge">{t(lang, 'csvDefaultEdge')}</label>
              <select
                id="csv-edge"
                className="select"
                value={defaultEdge}
                onChange={(e) => setDefaultEdge(e.target.value as EdgeType)}
              >
                <option value="pvc20">PVC/ABS 2.0 mm (1 side)</option>
                <option value="pvc04">PVC/ABS 0.4 mm (1 side)</option>
                <option value="none">—</option>
              </select>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <label className="form-label" style={{ margin: 0 }}>
              CSV / TSV
            </label>
            <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
              <FileUp size={13} /> {t(lang, 'chooseCsvFile')}
              <input
                type="file"
                accept=".csv,.tsv,.txt,text/csv"
                onChange={handleFileChange}
                style={{ display: 'none' }}
              />
            </label>
          </div>

          {fileError && (
            <div style={{ fontSize: 12, color: 'var(--rose-text)', fontWeight: 600 }}>
              {fileError}
            </div>
          )}

          <textarea
            className="input"
            rows={7}
            style={{ fontFamily: 'var(--font-mono)', fontSize: 12.5 }}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
          />

          <div
            style={{
              fontSize: 12.5,
              color: parsed.length > 0 ? 'var(--emerald-text)' : 'var(--rose-text)',
              fontWeight: 600,
            }}
          >
            {t(lang, 'csvParsedLines')}: {parsed.length} ({parsed.reduce((s, p) => s + p.qty, 0)} {t(lang, 'parts')})
          </div>

          {skipped.length > 0 && (
            <div
              style={{
                fontSize: 12,
                color: 'var(--accent-text)',
                background: 'var(--accent-soft)',
                border: '1px solid rgba(245,158,11,0.3)',
                borderRadius: 8,
                padding: '8px 10px',
                maxHeight: 110,
                overflowY: 'auto',
              }}
            >
              <b>
                {t(lang, 'skippedRows')} ({skipped.length}):
              </b>{' '}
              {skipped.map((s) => `#${s.line} (${skipReasonText(s.reason)})`).join(', ')}
            </div>
          )}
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
