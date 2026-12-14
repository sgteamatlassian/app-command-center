import { useMemo } from 'react';
import { appsInScope, healthOf } from '@shared/forecast';
import type { AppSubscriptionRecord } from '@shared/types';
import { money } from '../format';
import type { ViewProps } from './CommandCenter';

interface Group { key: string; apps: AppSubscriptionRecord[]; cost: number; actions: number }

function groupBy(apps: AppSubscriptionRecord[], keyOf: (a: AppSubscriptionRecord) => string, now: Date): Group[] {
  const map = new Map<string, Group>();
  for (const a of apps) {
    const k = keyOf(a) || 'Unassigned';
    const g = map.get(k) ?? { key: k, apps: [], cost: 0, actions: 0 };
    g.apps.push(a);
    g.cost += a.currentAnnualCost;
    if (healthOf(a, now) !== 'Optimal') g.actions += 1;
    map.set(k, g);
  }
  return [...map.values()].sort((a, b) => b.cost - a.cost);
}

function GroupTable({ title, groups, currency, showApps }: { title: string; groups: Group[]; currency: 'USD' | 'EUR'; showApps?: boolean }) {
  const total = groups.reduce((s, g) => s + g.cost, 0) || 1;
  return (
    <div className="card">
      <div className="card-head"><h2>{title}</h2></div>
      <table className="table">
        <thead><tr><th>{title.replace('By ', '')}</th><th className="num">Apps</th><th className="num">Annual cost</th><th className="num">Share</th><th className="num">Needs attention</th></tr></thead>
        <tbody>
          {groups.map((g) => (
            <tr key={g.key}>
              <td>
                <div className="app-name">{g.key}</div>
                {showApps && <div className="muted">{g.apps.map((a) => a.name).join(', ')}</div>}
              </td>
              <td className="num">{g.apps.length}</td>
              <td className="num">{money(g.cost, currency)}</td>
              <td className="num">{((g.cost / total) * 100).toFixed(0)}%</td>
              <td className="num">{g.actions ? <span className="warn-text">{g.actions}</span> : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Vendors({ data }: ViewProps) {
  const { settings } = data;
  const now = useMemo(() => new Date(), [data]);
  const apps = useMemo(() => appsInScope(data.apps, settings.kpiScope), [data.apps, settings.kpiScope]);
  return (
    <>
      <header className="page-header">
        <div>
          <h1>Vendors &amp; Compliance</h1>
          <p className="subtitle">Spend and open governance items grouped by vendor, cost center and platform.</p>
        </div>
      </header>
      <div className="stack">
        <GroupTable title="By Vendor" groups={groupBy(apps, (a) => a.vendor, now)} currency={settings.currency} showApps />
        <div className="grid-2">
          <GroupTable title="By Cost Center" groups={groupBy(apps, (a) => a.costCenter, now)} currency={settings.currency} />
          <GroupTable title="By Platform" groups={groupBy(apps, (a) => a.platform, now)} currency={settings.currency} />
        </div>
      </div>
    </>
  );
}
