import React from 'react';
import { AlertTriangle, Download, RefreshCw } from 'lucide-react';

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

  handleDownloadBackup = () => {
    const safeGet = (key: string) => {
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    };
    const dump: Record<string, unknown> = {
      exportedAt: new Date().toISOString(),
      workspace: safeGet('cutcraft_pro_workspace_intl_v3'),
      stock: safeGet('cutcraft_pro_stock_intl_v3'),
      fxRates: safeGet('cutcraft_pro_fx_rates_v1'),
      uiPrefs: safeGet('cutcraft_pro_ui_prefs_v1'),
    };
    const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cutcraft-backup-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }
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
            <h2 style={{ margin: 0, fontSize: 18 }}>Something went wrong</h2>
          </div>
          <p style={{ color: '#a1a1aa', fontSize: 13, marginTop: 10 }}>
            CutCraft Pro encountered an unexpected error. Your saved projects are still in local
            storage — download a backup before reloading if needed.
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
              <RefreshCw size={14} /> Reload
            </button>
            <button className="btn" onClick={this.handleDownloadBackup}>
              <Download size={14} /> Download Data Backup
            </button>
          </div>
        </div>
      </div>
    );
  }
}
