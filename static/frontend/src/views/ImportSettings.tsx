import { PRODUCT_LABELS } from '@shared/types';
import { useEffect, useRef, useState } from 'react';
import type { ImportHistoryEntry, ImportResult } from '@shared/types';
import { formatUtcTimestamp } from '@shared/forecast';
import { api, downloadText } from '../api';
import type { Section } from '../components/Sidebar';
import EditingView from './EditingView';
import SettingsForm from './SettingsForm';
import ColumnsPanel from './ColumnsPanel';
import AccessPanel from './AccessPanel';
import type { ViewProps } from './CommandCenter';

export type ImportTab = 'import' | 'visibility' | 'settings' | 'columns' | 'access' | 'history';

const TABS: { key: ImportTab; label: string }[] = [
  { key: 'import', label: 'Import CSV' },
  { key: 'visibility', label: 'Edit Visibility' },
  { key: 'settings', label: 'Forecast Settings' },
  { key: 'columns', label: 'Table Columns' },
  { key: 'access', label: 'Access' },
  { key: 'history', label: 'History & Data' },
];

export default function ImportSettings(props: ViewProps & { tab: ImportTab; setTab: (t: ImportTab) => void; navigate: (s: Section) => void }) {
  const { data, tab, setTab } = props;
  const [lastResult, setLastResult] = useState<ImportResult | null>(null);

  if (!data.isAdmin) {
    return (
      <>
        <header className="page-header"><div><h1>Import &amp; Settings</h1></div></header>
        <div className="card">
          <p>Only Confluence administrators can import data, change visibility or edit forecast settings.</p>
          <p className="muted">Last synchronized: {formatUtcTimestamp(data.settings.lastSyncAt)}</p>
        </div>
      </>
    );
  }

  return (
    <>
      <header className="page-header">
        <div>
          <h1>Import &amp; Settings</h1>
          <p className="subtitle">
            Upload the {PRODUCT_LABELS[data.product]} app inventory, curate which apps appear on the dashboard, and tune forecast assumptions.
            Everything here except Access applies to the {PRODUCT_LABELS[data.product]} command center only.
          </p>
        </div>
      </header>
      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} className={`tab ${tab === t.key ? 'active' : ''}`} onClick={() => setTab(t.key)}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'import' && (
        <ImportPanel
          {...props}
          lastResult={lastResult}
          onImported={(r) => {
            setLastResult(r);
            if (r.entry.addedCount + r.entry.updatedCount > 0) setTab('visibility');
          }}
        />
      )}
      {tab === 'visibility' && <EditingView {...props} lastResult={lastResult} />}
      {tab === 'settings' && <SettingsForm {...props} />}
      {tab === 'columns' && <ColumnsPanel {...props} />}
      {tab === 'access' && <AccessPanel {...props} />}
      {tab === 'history' && <HistoryPanel {...props} />}
    </>
  );
}

function ImportPanel({ data, reload, setNotice, lastResult, onImported }: ViewProps & { lastResult: ImportResult | null; onImported: (r: ImportResult) => void }) {
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(lastResult);
  const input = useRef<HTMLInputElement>(null);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 2_000_000) {
      setNotice({ tone: 'error', text: 'The CSV file is too large (limit 2 MB).' });
      return;
    }
    setBusy(true);
    try {
      const text = await file.text();
      const r = await api.importCsv(text, file.name);
      setResult(r);
      const errors = r.issues.filter((i) => i.level === 'error').length;
      const written = r.entry.addedCount + r.entry.updatedCount;
      setNotice(
        written > 0
          ? { tone: errors ? 'warning' : 'success', text: `Imported ${file.name}: ${r.entry.addedCount} new, ${r.entry.updatedCount} updated${r.entry.hiddenPreservedCount ? `, ${r.entry.hiddenPreservedCount} hidden apps kept hidden` : ''}${errors ? `, ${errors} row(s) skipped` : ''}. Review visibility below.` }
          : { tone: 'error', text: `Nothing was imported from ${file.name}. See the issues listed.` },
      );
      await reload();
      onImported(r);
    } catch (e) {
      setNotice({ tone: 'error', text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  const downloadTemplate = async () => {
    try {
      downloadText(`app-command-center-${data.product}-template.csv`, await api.getSampleTemplate());
    } catch (e) {
      setNotice({ tone: 'error', text: e instanceof Error ? e.message : String(e) });
    }
  };

  return (
    <div className="stack">
      <div
        className={`dropzone ${drag ? 'drag' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); void handleFile(e.dataTransfer.files[0]); }}
      >
        <h2 style={{ margin: '0 0 8px', fontSize: 16 }}>Upload an app inventory CSV</h2>
        <p className="muted" style={{ margin: '0 0 16px' }}>
          Drop a file here or choose one. Re-importing updates billing and catalogue fields but never changes visibility, owner, cost center or notes you set here.
        </p>
        <div className="toolbar" style={{ justifyContent: 'center' }}>
          <button className="btn btn-primary" onClick={() => input.current?.click()} disabled={busy}>{busy ? 'Importing…' : 'Choose CSV file'}</button>
          <button className="btn" onClick={() => void downloadTemplate()}>Download sample CSV template</button>
        </div>
        <input ref={input} type="file" accept=".csv,text/csv" hidden onChange={(e) => void handleFile(e.target.files?.[0])} />
      </div>

      <div className="card">
        <div className="card-head"><h2>Expected columns</h2></div>
        <p className="muted" style={{ marginTop: 0 }}>
          Headers are matched case-insensitively with common aliases (e.g. “App Name”, “Renewal Date”, “Monthly Cost”). Required: <b>name</b>, <b>vendor</b> (or <b>appKey</b>), <b>cost</b>.
          Optional: appKey, version, licenseTier, seats, billingCycle (monthly | annual | free), expirationDate (YYYY-MM-DD), platform, category, status, updateStatus, tierJumpCost, owner, costCenter, notes.
          Monthly costs are annualised (× 12). Without an appKey, a stable key is derived from vendor + name.
        </p>
      </div>

      {result && (
        <div className="card">
          <div className="card-head">
            <h2>Last import</h2>
            <span className="muted">{formatUtcTimestamp(result.entry.uploadedAt)}</span>
          </div>
          <div className="kpi-sub" style={{ fontSize: 13 }}>
            <span>Rows: <b>{result.entry.totalRows}</b></span>
            <span>New: <b>{result.entry.addedCount}</b></span>
            <span>Updated: <b>{result.entry.updatedCount}</b></span>
            <span>Hidden kept hidden: <b>{result.entry.hiddenPreservedCount}</b></span>
            <span>Errors: <b>{result.issues.filter((i) => i.level === 'error').length}</b></span>
            <span>Warnings: <b>{result.issues.filter((i) => i.level === 'warning').length}</b></span>
          </div>
          {result.issues.length > 0 && (
            <ul className="issues">
              {result.issues.map((i, n) => (
                <li key={n} className={i.level}>{i.row ? `Row ${i.row}: ` : ''}{i.message}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function HistoryPanel({ data, reload, setNotice }: ViewProps) {
  const [history, setHistory] = useState<ImportHistoryEntry[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.getImportHistory().then(setHistory).catch((e) => setNotice({ tone: 'error', text: String(e?.message ?? e) }));
  }, [data, setNotice]);

  const run = async (fn: () => Promise<string>) => {
    setBusy(true);
    try {
      setNotice({ tone: 'success', text: await fn() });
      await reload();
    } catch (e) {
      setNotice({ tone: 'error', text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  // In-app confirmation: native confirm() dialogs are unreliable inside Forge's sandboxed iframe.
  const [confirmingReset, setConfirmingReset] = useState(false);
  const reset = () => {
    setConfirmingReset(false);
    void run(async () => `Deleted ${(await api.resetData()).deleted} apps.`);
  };

  return (
    <div className="stack">
      <div className="card">
        <div className="card-head"><h2>Import history (last 20)</h2></div>
        {!history ? (
          <p className="muted">Loading…</p>
        ) : history.length === 0 ? (
          <p className="muted">No imports yet.</p>
        ) : (
          <table className="table">
            <thead><tr><th>When</th><th>Source</th><th>Uploaded by</th><th className="num">Rows</th><th className="num">Added</th><th className="num">Updated</th><th className="num">Hidden kept</th><th>Import ID</th></tr></thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.importId}>
                  <td>{formatUtcTimestamp(h.uploadedAt)}</td>
                  <td>{h.source === 'sample' ? 'Sample data' : 'CSV'}</td>
                  <td className="muted">{h.uploadedBy}</td>
                  <td className="num">{h.totalRows}</td>
                  <td className="num">{h.addedCount}</td>
                  <td className="num">{h.updatedCount}</td>
                  <td className="num">{h.hiddenPreservedCount}</td>
                  <td className="muted">{h.importId}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <div className="card">
        <div className="card-head"><h2>Data</h2></div>
        <div className="toolbar">
          <button className="btn" disabled={busy || data.totalImported > 0} title={data.totalImported > 0 ? 'Only available when no apps are stored' : ''} onClick={() => void run(async () => `Loaded ${(await api.loadSampleData()).loaded} sample apps.`)}>
            Load Sample Data
          </button>
          {!confirmingReset && (
            <button className="btn btn-danger" disabled={busy || data.totalImported === 0} onClick={() => setConfirmingReset(true)}>Reset all data</button>
          )}
        </div>
        {confirmingReset && (
          <div className="banner banner-error" role="alertdialog" aria-label="Confirm reset" style={{ marginTop: 12, marginBottom: 0 }}>
            <span>
              Delete all {data.totalImported} imported apps, their curation (visibility, owners, cost centers, notes) and the import history?
              This cannot be undone. Forecast settings are reset to defaults; access settings are kept.
            </span>
            <div className="toolbar">
              <button className="btn" onClick={() => setConfirmingReset(false)} disabled={busy}>Cancel</button>
              <button className="btn btn-danger" onClick={reset} disabled={busy}>Yes, delete everything</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
