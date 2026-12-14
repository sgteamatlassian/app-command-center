import { useMemo } from 'react';
import { daysUntilExpiry, formatDisplayDate, isPaid, sydneyRolloverInstant } from '@shared/forecast';
import type { AppSubscriptionRecord } from '@shared/types';
import { money, daysLabel } from '../format';
import { StatusLozenge } from '../components/Lozenge';
import type { ViewProps } from './CommandCenter';

const BUCKETS = [
  { key: 'expired', label: 'Expired', test: (d: number) => d <= 0, color: '#AE2E24' },
  { key: '30', label: 'Within 30 days', test: (d: number) => d > 0 && d <= 30, color: '#E2483D' },
  { key: '60', label: '31–60 days', test: (d: number) => d > 30 && d <= 60, color: '#E2B203' },
  { key: '90', label: '61–90 days', test: (d: number) => d > 60 && d <= 90, color: '#FCA700' },
  { key: 'later', label: 'Later than 90 days', test: (d: number) => d > 90, color: '#22A06B' },
];

const fmtUtc = (d: Date) => d.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';

export default function Renewals({ data }: ViewProps) {
  const { apps, settings } = data;
  const now = useMemo(() => new Date(), [data]);
  const rows = useMemo(
    () =>
      apps
        .filter((a) => a.visible && isPaid(a))
        .map((a) => ({ app: a, days: daysUntilExpiry(a.expirationDate, now) }))
        .sort((a, b) => (a.days ?? 99999) - (b.days ?? 99999)),
    [apps, now],
  );
  const undated = rows.filter((r) => r.days === null);

  return (
    <>
      <header className="page-header">
        <div>
          <h1>License &amp; Renewals</h1>
          <p className="subtitle">Licences roll over at 00:00 Australia/Sydney time on the listed date. Countdown is in whole days until that moment.</p>
        </div>
      </header>
      {BUCKETS.map((b) => {
        const items = rows.filter((r): r is { app: AppSubscriptionRecord; days: number } => r.days !== null && b.test(r.days));
        if (!items.length) return null;
        const total = items.reduce((s, r) => s + r.app.currentAnnualCost, 0);
        return (
          <div className="card" key={b.key} style={{ marginBottom: 16 }}>
            <div className="card-head">
              <h2><span className="legend-swatch" style={{ background: b.color }} />{b.label} <span className="muted">({items.length})</span></h2>
              <b>{money(total, settings.currency)}</b>
            </div>
            <table className="table">
              <thead><tr><th>App</th><th>Status</th><th>Expiration</th><th>Sydney rollover</th><th style={{ width: '22%' }}>Countdown</th><th className="num">Annual cost</th><th>Owner</th></tr></thead>
              <tbody>
                {items.map(({ app, days }) => {
                  const rollover = app.expirationDate ? sydneyRolloverInstant(app.expirationDate) : null;
                  return (
                    <tr key={app.appKey}>
                      <td><div className="app-name">{app.name}</div><div className="muted">{app.vendor} · {app.billingCycle}</div></td>
                      <td><StatusLozenge status={app.status} /></td>
                      <td>{formatDisplayDate(app.expirationDate)}</td>
                      <td className="muted">{rollover ? fmtUtc(rollover) : '—'}</td>
                      <td>
                        <div style={{ fontSize: 12, marginBottom: 4 }}>{daysLabel(days)}</div>
                        <div className="timeline-bar"><div className="timeline-fill" style={{ width: `${Math.max(3, Math.min(100, 100 - (days / 365) * 100))}%`, background: b.color }} /></div>
                      </td>
                      <td className="num">{money(app.currentAnnualCost, settings.currency)}</td>
                      <td>{app.owner || <span className="muted">Unassigned</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        );
      })}
      {undated.length > 0 && (
        <div className="card">
          <div className="card-head"><h2>No expiration date <span className="muted">({undated.length})</span></h2></div>
          <p className="muted">These paid apps have no renewal date in the last CSV import; they are budgeted in the current month.</p>
          <ul>{undated.map((r) => <li key={r.app.appKey}>{r.app.name} — {r.app.vendor}</li>)}</ul>
        </div>
      )}
      {rows.length === 0 && <div className="card center">No visible paid apps.</div>}
    </>
  );
}
