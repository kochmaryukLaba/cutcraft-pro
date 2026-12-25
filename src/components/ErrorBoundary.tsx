import React from 'react';
import { AlertTriangle, Download, RefreshCw } from 'lucide-react';
import { LanguageCode } from '../types';
import { t } from '../utils/i18n';
import { downloadStorageBackup } from '../utils/storage';

/** App ставит язык в <html lang>; после падения состояние App уже недоступно. */
function currentLang(): LanguageCode {
  const lang = document.documentElement.lang as LanguageCode;
  return ['en', 'de', 'es', 'fr'].includes(lang) ? lang : 'en';
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : String(error),
    };
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }
    const lang = currentLang();
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
          background: '#09090b',
          color: '#f4f4f5',
        }}
      >
        <div
          style={{
            maxWidth: 480,
            width: '100%',
            background: '#111114',
            border: '1px solid rgba(244,63,94,0.35)',
            borderRadius: 14,
            padding: 24,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#fb7185' }}>
            <AlertTriangle size={22} />
            <h2 style={{ margin: 0, fontSize: 18 }}>{t(lang, 'crashTitle')}</h2>
          </div>
          <p style={{ color: '#a1a1aa', fontSize: 13, marginTop: 10 }}>
            {t(lang, 'crashText')}
          </p>
          {this.state.message && (
            <pre
              className="mono"
              style={{
                background: '#09090b',
                padding: 10,
                borderRadius: 8,
                fontSize: 11.5,
                overflowX: 'auto',
                color: '#fda4af',
              }}
            >
              {this.state.message}
            </pre>
          )}
          <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
            <button className="btn btn-primary" onClick={() => window.location.reload()}>
              <RefreshCw size={14} /> {t(lang, 'reload')}
            </button>
            <button className="btn" onClick={downloadStorageBackup}>
              <Download size={14} /> {t(lang, 'downloadBackup')}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
