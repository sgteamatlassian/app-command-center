import { useEffect, useMemo, useState } from 'react';
import { PRODUCTS, PRODUCT_LABELS, type DashboardPayload, type Product } from '@shared/types';
import { computeKpis, daysUntilExpiry, formatDisplayDate, formatUtcTimestamp, isPaid } from '@shared/forecast';
import { ApiError, api, setActiveProduct } from '../api';
import { money, daysLabel, daysTone } from '../format';
import KpiCards from '../components/KpiCards';

export default function SnapshotMacro() {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [noAccess, setNoAccess] = useState(false);
  const [product, setProduct] = useState<Product>('confluence');

  useEffect(() => {
    let current = true;
    setActiveProduct(product);
    setData(null);
    setError(null);
    api
      .getDashboard()
      .then((d) => current && setData(d))
      .catch((e) => {
        if (!current) return;
        if (e instanceof ApiError && e.forbidden) setNoAccess(true);
        else setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      current = false;
    };
  }, [product]);

  const tabs = (
    <div className="product-switch product-switch-inline" role="tablist" aria-label="Command center">
      {PRODUCTS.map((p) => (
        <button key={p} role="tab" aria-selected={product === p} className={`product-tab ${product === p ? 'active' : ''}`} onClick={() => setProduct(p)}>
          {PRODUCT_LABELS[p]}
        </button>
      ))}
    </div>
  );

  const now = useMemo(() => new Date(), [data]);
  const upcoming = useMemo(
    () =>
      (data?.apps ?? [])
        .filter((a) => a.visible && isPaid(a))
        .map((a) => ({ app: a, days: daysUntilExpiry(a.expirationDate, now) }))
        .filter((x): x is { app: typeof x.app; days: number } => x.days !== null && x.days > 0)
        .sort((a, b) => a.days - b.days)
        .slice(0, 5),
    [data, now],
  );

  if (noAccess) return <div className="snapshot muted">App Command Center data is restricted. Ask a Confluence administrator for access.</div>;
  if (error) return <div className="snapshot">{tabs}<div className="banner-error">App Command Center: {error}</div></div>;
  if (!data) return <div className="snapshot">{tabs}<div className="muted">Loading the {PRODUCT_LABELS[product]} snapshot…</div></div>;
  if (data.totalImported === 0)
    return <div className="snapshot">{tabs}<div className="muted">The {PRODUCT_LABELS[product]} command center has no data yet. An administrator can import a CSV from the App Command Center page.</div></div>;

  const kpis = computeKpis(data.apps, data.settings, now);
  return (
    <div className="snapshot">
      {tabs}
      <div className="card-head" style={{ marginBottom: 8 }}>
        <h2 style={{ fontSize: 15, margin: 0 }}>{PRODUCT_LABELS[product]} App Command Center Snapshot</h2>
        <span className="muted">Last synchronized: {formatUtcTimestamp(data.settings.lastSyncAt)}</span>
      </div>
      <KpiCards kpis={kpis} currency={data.settings.currency} users={data.settings.currentBillableUsers} />
      <table className="table">
        <thead><tr><th>Upcoming renewal</th><th>Date</th><th>Countdown</th><th className="num">Annual cost</th></tr></thead>
        <tbody>
          {upcoming.map(({ app, days }) => (
            <tr key={app.appKey}>
              <td><span className="app-name">{app.name}</span> <span className="muted">· {app.vendor}</span></td>
              <td>{formatDisplayDate(app.expirationDate)}</td>
              <td className={daysTone(days)}>{daysLabel(days)}</td>
              <td className="num">{money(app.currentAnnualCost, data.settings.currency)}</td>
            </tr>
          ))}
          {upcoming.length === 0 && <tr><td colSpan={4} className="muted">No upcoming renewals.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
