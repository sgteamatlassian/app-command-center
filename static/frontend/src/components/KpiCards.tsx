import type { Kpis } from '@shared/forecast';
import { formatDisplayDate } from '@shared/forecast';
import type { Currency } from '@shared/types';
import { money, pct } from '../format';

export default function KpiCards({ kpis, currency, users }: { kpis: Kpis; currency: Currency; users: number }) {
  const scopeBadge = kpis.excludesHidden ? <span className="scope-badge" title="Totals exclude hidden apps">Visible only</span> : null;
  return (
    <div className="kpi-row">
      <div className="card">
        <div className="kpi-label">Total Purchased Apps {scopeBadge}</div>
        <div className="kpi-value">{kpis.totalApps} <small>Active</small></div>
        <div className="kpi-sub">
          <span>Paid: <b>{kpis.paidCount}</b></span>
          <span>Free: <b>{kpis.freeCount}</b></span>
          <span>Pending Review: <b>{kpis.pendingReviewCount}</b></span>
        </div>
      </div>
      <div className="card">
        <div className="kpi-label">Annual Forecasted Cost {scopeBadge}</div>
        <div className="kpi-value">{money(kpis.annualForecast, currency)}</div>
        <div className="kpi-sub">
          <span className={kpis.yoyDeltaPct !== null && kpis.yoyDeltaPct > 0 ? 'delta-up' : 'delta-down'}>
            {pct(kpis.yoyDeltaPct)} YoY
          </span>
          <span title={`Based on ${users} billable users`}>
            {kpis.costPerUserMonth !== null ? `${money(kpis.costPerUserMonth, currency)} / user / month` : '—'}
          </span>
        </div>
      </div>
      <div className="card">
        <div className="kpi-label">Upcoming Renewals (60 Days)</div>
        <div className="kpi-value">
          {kpis.renewals60Count} <small>{money(kpis.renewals60Value, currency)}</small>
        </div>
        <div className="kpi-sub">
          {kpis.nextRenewal ? (
            <span>
              Next: <b>{kpis.nextRenewal.name}</b> · {formatDisplayDate(kpis.nextRenewal.date)} ({kpis.nextRenewal.days}d)
            </span>
          ) : (
            <span>No renewals in the next 60 days</span>
          )}
        </div>
      </div>
      <div className="card">
        <div className="kpi-label">Updates &amp; Compliance</div>
        <div className="kpi-value">
          {kpis.complianceActions} <small>action items</small>
        </div>
        <div className="kpi-sub">
          <span>Scope approvals: <b>{kpis.scopeApprovals}</b></span>
          <span>Connect → Forge: <b>{kpis.connectMigrations}</b></span>
        </div>
      </div>
    </div>
  );
}
