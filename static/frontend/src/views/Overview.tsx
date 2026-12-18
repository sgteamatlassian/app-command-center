import { PRODUCT_LABELS } from '@shared/types';
import { useMemo, useState } from 'react';
import {
  buildForecast,
  categoryBreakdown,
  computeKpis,
  formatUtcTimestamp,
  healthBreakdown,
  healthOf,
  type Health,
} from '@shared/forecast';
import type { Section } from '../components/Sidebar';
import type { ImportTab } from './ImportSettings';
import type { ViewProps } from './CommandCenter';
import KpiCards from '../components/KpiCards';
import ForecastChart from '../components/ForecastChart';
import CategoryDonut from '../components/CategoryDonut';
import InventoryTable from '../components/InventoryTable';
import EmptyState from './EmptyState';

export default function Overview({
  data,
  reload,
  setNotice,
  navigate,
  exportReport,
}: ViewProps & { navigate: (s: Section, tab?: ImportTab) => void; exportReport: (costCenter?: string) => Promise<void> }) {
  const { apps, settings, isAdmin } = data;
  const [range, setRange] = useState(12);
  const [costCenter, setCostCenter] = useState('');
  const [health, setHealth] = useState<Health | null>(null);
  const now = useMemo(() => new Date(), [data]);

  const costCenters = useMemo(() => [...new Set(apps.map((a) => a.costCenter).filter(Boolean))].sort(), [apps]);
  const filtered = useMemo(() => (costCenter ? apps.filter((a) => a.costCenter === costCenter) : apps), [apps, costCenter]);
  const kpis = useMemo(() => computeKpis(filtered, settings, now), [filtered, settings, now]);
  const forecast = useMemo(() => buildForecast(filtered, settings, range, now), [filtered, settings, range, now]);
  const slices = useMemo(() => categoryBreakdown(filtered, settings.kpiScope), [filtered, settings]);
  const healthCounts = useMemo(() => healthBreakdown(filtered, settings.kpiScope, now), [filtered, settings, now]);
  const tableApps = useMemo(
    () => filtered.filter((a) => a.visible && (!health || healthOf(a, now) === health)),
    [filtered, health, now],
  );

  if (data.totalImported === 0) {
    return <EmptyState product={data.product} isAdmin={isAdmin} reload={reload} setNotice={setNotice} onImport={() => navigate('import', 'import')} />;
  }

  const visibleCount = apps.filter((a) => a.visible).length;

  return (
    <>
      <header className="page-header">
        <div>
          <h1>{PRODUCT_LABELS[data.product]} App Command Center</h1>
          <p className="subtitle">Purchased {PRODUCT_LABELS[data.product]} Marketplace apps, renewals, forecasted spend and governance status for this site.</p>
        </div>
        <div className="toolbar">
          <select className="select" value={range} onChange={(e) => setRange(Number(e.target.value))} aria-label="Date range">
            <option value={6}>Next 6 months</option>
            <option value={12}>Next 12 months</option>
            <option value={24}>Next 24 months</option>
          </select>
          <select className="select" value={costCenter} onChange={(e) => setCostCenter(e.target.value)} aria-label="Filter: Cost Center">
            <option value="">Cost Center: All</option>
            {costCenters.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          {isAdmin && <button className="btn btn-primary" onClick={() => navigate('import', 'import')}>Import CSV</button>}
          {isAdmin && <button className="btn" onClick={() => navigate('import', 'visibility')}>Edit Visibility</button>}
          <button className="btn" onClick={() => void exportReport(costCenter)}>Export Report</button>
          {isAdmin && <button className="btn" onClick={() => navigate('import', 'settings')}>Forecast Settings</button>}
        </div>
      </header>

      <KpiCards kpis={kpis} currency={settings.currency} users={settings.currentBillableUsers} />

      <div className="analytics-row">
        <div className="card">
          <div className="card-head">
            <h2>{range}-Month Renewal &amp; Cost Forecast</h2>
            <span className="muted">
              {forecast.tierCrossingMonth !== null
                ? `Tier threshold (${settings.tierStepThresholdUsers} users) projected in month ${forecast.tierCrossingMonth}`
                : 'No tier jump projected in range'}
              {kpis.excludesHidden && <> · <span className="scope-badge">Excludes hidden apps</span></>}
            </span>
          </div>
          <ForecastChart months={forecast.months} currency={settings.currency} />
        </div>
        <div className="card">
          <div className="card-head">
            <h2>Cost &amp; Security Health Breakdown</h2>
            {health && <button className="btn btn-subtle" onClick={() => setHealth(null)}>Clear filter</button>}
          </div>
          <CategoryDonut slices={slices} health={healthCounts} currency={settings.currency} onHealthClick={(h) => setHealth((cur) => (cur === h ? null : h))} />
        </div>
      </div>

      <InventoryTable
        apps={tableApps}
        settings={settings}
        title={health ? `App Subscription & Status Inventory — ${health}` : 'App Subscription & Status Inventory'}
      />

      <p className="footer-note">
        Showing {visibleCount} of {data.totalImported} imported apps
        {data.hiddenCount > 0 && <> ({data.hiddenCount} hidden)</>} • Last synchronized: {formatUtcTimestamp(settings.lastSyncAt)}
      </p>
    </>
  );
}
