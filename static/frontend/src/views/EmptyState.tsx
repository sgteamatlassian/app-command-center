import { useState } from 'react';
import { PRODUCT_LABELS, type Product } from '@shared/types';
import { api } from '../api';
import type { Notice } from './CommandCenter';

export default function EmptyState({
  product,
  isAdmin,
  reload,
  setNotice,
  onImport,
}: {
  product: Product;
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
      <h2>Welcome to the {PRODUCT_LABELS[product]} App Command Center</h2>
      <p className="subtitle" style={{ maxWidth: 560, margin: '0 auto 20px' }}>
        Atlassian doesn't let one app list the other apps installed on a site, so the {PRODUCT_LABELS[product]} inventory comes
        from a CSV you put together from Atlassian Administration (Billing → Manage subscriptions) and {product === 'jira' ? 'Jira' : 'Confluence'}'s
        Manage apps page.
      </p>
      {isAdmin ? (
        <div className="toolbar" style={{ justifyContent: 'center' }}>
          <button className="btn btn-primary" onClick={onImport}>Import CSV</button>
          <button className="btn" onClick={() => void loadSample()} disabled={busy}>{busy ? 'Loading…' : 'Load Sample Data'}</button>
        </div>
      ) : (
        <p className="muted">Ask a Confluence administrator to import the {PRODUCT_LABELS[product]} app inventory.</p>
      )}
    </div>
  );
}
