import { useMemo, useState } from 'react';
import type { AppSubscriptionRecord, ForecastSettings } from '@shared/types';
import { daysUntilExpiry, formatDisplayDate, forecastedRenewalCost } from '@shared/forecast';
import { money, daysLabel, daysTone } from '../format';
import { StatusLozenge, UpdateLozenge } from './Lozenge';

import { INVENTORY_COLUMNS, sanitizeColumns, type InventoryColumnKey } from '@shared/columns';

type SortKey = InventoryColumnKey;

/** Sorts "9.2.0" before "10.0.0" by zero-padding numeric parts; unknown versions sort last. */
function versionSortKey(v: string | undefined): string {
  if (!v) return '~';
  return v.replace(/\d+/g, (n) => n.padStart(6, '0')).toLowerCase();
}

export default function InventoryTable({
  apps,
  settings,
  pageSize = 20,
  title = 'App Subscription & Status Inventory',
  actions,
}: {
  apps: AppSubscriptionRecord[];
  settings: ForecastSettings;
  pageSize?: number;
  title?: string;
  actions?: React.ReactNode;
}) {
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'expirationDate', dir: 1 });
  const [page, setPage] = useState(0);
  const [query, setQuery] = useState('');
  const now = useMemo(() => new Date(), []);
  const columns = useMemo(
    () => sanitizeColumns(settings.inventoryColumns).map((k) => INVENTORY_COLUMNS.find((c) => c.key === k)!),
    [settings.inventoryColumns],
  );

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? apps.filter((a) => [a.name, a.vendor, a.owner, a.costCenter, a.licenseTier, a.appVersion ?? ''].some((v) => v.toLowerCase().includes(q)))
      : apps;
    const value = (a: AppSubscriptionRecord): string | number => {
      switch (sort.key) {
        case 'forecast':
          return forecastedRenewalCost(a, settings, now);
        case 'expirationDate':
          return a.expirationDate ?? '9999-12-31';
        case 'currentAnnualCost':
          return a.currentAnnualCost;
        case 'appVersion':
          return versionSortKey(a.appVersion);
        case 'billableSeats':
          return a.billableSeats ?? -1;
        default:
          return String(a[sort.key] ?? '').toLowerCase();
      }
    };
    return [...filtered].sort((a, b) => {
      const va = value(a);
      const vb = value(b);
      return (va < vb ? -1 : va > vb ? 1 : 0) * sort.dir;
    });
  }, [apps, sort, query, settings, now]);

  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(page, pages - 1);
  const visibleRows = rows.slice(current * pageSize, current * pageSize + pageSize);

  const toggleSort = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: 1 }));

  return (
    <div className="card">
      <div className="card-head">
        <h2>{title}</h2>
        <div className="toolbar">
          <input className="input" placeholder="Search apps, vendors, owners…" value={query} onChange={(e) => { setQuery(e.target.value); setPage(0); }} />
          {actions}
        </div>
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c.key} className={`sortable ${'num' in c && c.num ? 'num' : ''}`} onClick={() => toggleSort(c.key)} aria-sort={sort.key === c.key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
                  {c.label} {sort.key === c.key ? (sort.dir === 1 ? '▲' : '▼') : ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((a) => {
              const days = daysUntilExpiry(a.expirationDate, now);
              return (
                <tr key={a.appKey}>
                  {columns.map((c) => {
                    switch (c.key) {
                      case 'name':
                        return (
                          <td key={c.key}>
                            <div className="app-name">{a.name}</div>
                            <div className="muted">{a.vendor} · {a.platform}</div>
                          </td>
                        );
                      case 'appVersion':
                        return <td key={c.key} className="version">{a.appVersion || <span className="muted">—</span>}</td>;
                      case 'status':
                        return <td key={c.key}><StatusLozenge status={a.status} /></td>;
                      case 'licenseTier':
                        return <td key={c.key}>{a.licenseTier || '—'}</td>;
                      case 'expirationDate':
                        return (
                          <td key={c.key}>
                            <div>{formatDisplayDate(a.expirationDate)}</div>
                            {a.billingCycle !== 'free' && <div className={daysTone(days)} style={{ fontSize: 12 }}>{daysLabel(days)}</div>}
                          </td>
                        );
                      case 'updateStatus':
                        return <td key={c.key}><UpdateLozenge status={a.updateStatus} /></td>;
                      case 'currentAnnualCost':
                        return <td key={c.key} className="num">{money(a.currentAnnualCost, settings.currency)}</td>;
                      case 'forecast':
                        return <td key={c.key} className="num">{money(forecastedRenewalCost(a, settings, now), settings.currency)}</td>;
                      case 'costCenter':
                        return (
                          <td key={c.key}>
                            <div>{a.costCenter || '—'}</div>
                            <div className="muted">{a.owner || 'Unassigned'}</div>
                          </td>
                        );
                      case 'category':
                        return <td key={c.key}>{a.category}</td>;
                      case 'platform':
                        return <td key={c.key}>{a.platform}</td>;
                      case 'billingCycle':
                        return <td key={c.key} style={{ textTransform: 'capitalize' }}>{a.billingCycle}</td>;
                      case 'billableSeats':
                        return <td key={c.key} className="num">{a.billableSeats ?? '—'}</td>;
                      case 'notes':
                        return <td key={c.key} className="notes-cell">{a.notes || <span className="muted">—</span>}</td>;
                    }
                  })}
                </tr>
              );
            })}
            {visibleRows.length === 0 && (
              <tr><td colSpan={columns.length} className="muted" style={{ textAlign: 'center', padding: 24 }}>No apps match.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {rows.length > pageSize && (
        <div className="pager">
          <span className="muted">{current * pageSize + 1}–{Math.min(rows.length, (current + 1) * pageSize)} of {rows.length}</span>
          <div className="toolbar">
            <button className="btn" disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</button>
            <button className="btn" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>Next</button>
          </div>
        </div>
      )}
    </div>
  );
}
