import { useState } from 'react';
import { api } from '../api';
import type { Notice } from './CommandCenter';

export default function EmptyState({
  isAdmin,
  reload,
  setNotice,
  onImport,
}: {
  isAdmin: boolean;
  reload: () => Promise<void>;
  setNotice: (n: Notice | null) => void;
  onImport: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const loadSample = async () => {
    setBusy(true);
    try {
      const { loaded } = await api.loadSampleData();
      setNotice({ tone: 'success', text: `Loaded ${loaded} sample apps. Replace them with a real CSV export any time.` });
      await reload();
    } catch (e) {
      setNotice({ tone: 'error', text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="card empty">
      <h2>Welcome to App Command Center</h2>
      <p className="subtitle" style={{ maxWidth: 560, margin: '0 auto 20px' }}>
        Confluence Cloud doesn't let one app list the other apps installed on a site, so the inventory comes from a CSV export
        from Atlassian Administration (Billing → Subscriptions / Apps).
      </p>
      {isAdmin ? (
        <div className="toolbar" style={{ justifyContent: 'center' }}>
          <button className="btn btn-primary" onClick={onImport}>Import CSV</button>
          <button className="btn" onClick={() => void loadSample()} disabled={busy}>{busy ? 'Loading…' : 'Load Sample Data'}</button>
        </div>
      ) : (
        <p className="muted">Ask a Confluence administrator to import the app inventory.</p>
      )}
    </div>
  );
}
