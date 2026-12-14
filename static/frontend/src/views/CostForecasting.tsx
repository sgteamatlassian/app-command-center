import { useMemo, useState } from 'react';
import { buildForecast, marketplaceAnnualEquivalent, monthlyToAnnual } from '@shared/forecast';
import type { ForecastSettings } from '@shared/types';
import ForecastChart from '../components/ForecastChart';
import { api } from '../api';
import { money } from '../format';
import type { ViewProps } from './CommandCenter';

export default function CostForecasting({ data, reload, setNotice }: ViewProps) {
  const { apps, settings, isAdmin } = data;
  const [sim, setSim] = useState<ForecastSettings>(settings);
  const [horizon, setHorizon] = useState(12);
  const [saving, setSaving] = useState(false);
  const now = useMemo(() => new Date(), []);

  const baseline = useMemo(() => buildForecast(apps, settings, horizon, now), [apps, settings, horizon, now]);
  const scenario = useMemo(() => buildForecast(apps, sim, horizon, now), [apps, sim, horizon, now]);
  const delta = scenario.total - baseline.total;
  const set = (patch: Partial<ForecastSettings>) => setSim((s) => ({ ...s, ...patch }));

  const saveDefaults = async () => {
    setSaving(true);
    try {
      await api.updateForecastSettings(sim);
      setNotice({ tone: 'success', text: 'Scenario saved as the default forecast settings.' });
      await reload();
    } catch (e) {
      setNotice({ tone: 'error', text: e instanceof Error ? e.message : String(e) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <header className="page-header">
        <div>
          <h1>Cost Forecasting</h1>
          <p className="subtitle">What-if simulator for seat growth and licence tier jumps. Changes here are not saved unless you save them as defaults.</p>
        </div>
        <div className="toolbar">
          <select className="select" value={horizon} onChange={(e) => setHorizon(Number(e.target.value))}>
            <option value={6}>6 months</option>
            <option value={12}>12 months</option>
            <option value={24}>24 months</option>
          </select>
          <button className="btn" onClick={() => setSim(settings)}>Reset scenario</button>
          {isAdmin && <button className="btn btn-primary" onClick={() => void saveDefaults()} disabled={saving}>Save as defaults</button>}
        </div>
      </header>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="form-grid">
          <label className="field">
            Current billable users
            <input className="input" type="number" min={0} value={sim.currentBillableUsers} onChange={(e) => set({ currentBillableUsers: Number(e.target.value) })} />
          </label>
          <label className="field">
            Monthly seat growth (%)
            <input className="input" type="number" step={0.1} value={sim.monthlySeatGrowthPct} onChange={(e) => set({ monthlySeatGrowthPct: Number(e.target.value) })} />
          </label>
          <label className="field">
            Tier step threshold (users)
            <input className="input" type="number" min={1} value={sim.tierStepThresholdUsers} onChange={(e) => set({ tierStepThresholdUsers: Number(e.target.value) })} />
          </label>
          <label className="field">
            KPI scope
            <select className="select" value={sim.kpiScope} onChange={(e) => set({ kpiScope: e.target.value as ForecastSettings['kpiScope'] })}>
              <option value="visible_only">Visible apps only</option>
              <option value="all_paid">All paid apps (incl. hidden)</option>
            </select>
          </label>
        </div>
      </div>

      <div className="kpi-row">
        <div className="card"><div className="kpi-label">Scenario total ({horizon} mo)</div><div className="kpi-value">{money(scenario.total, sim.currency)}</div><div className="kpi-sub">Baseline {money(baseline.total, settings.currency)}</div></div>
        <div className="card"><div className="kpi-label">Difference vs. saved settings</div><div className={`kpi-value ${delta > 0 ? 'delta-up' : delta < 0 ? 'delta-down' : ''}`}>{delta >= 0 ? '+' : ''}{money(delta, sim.currency)}</div></div>
        <div className="card"><div className="kpi-label">Projected tier jump cost</div><div className="kpi-value">{money(scenario.totalTierJump, sim.currency)}</div><div className="kpi-sub">{scenario.tierCrossingMonth !== null ? `Threshold crossed in month ${scenario.tierCrossingMonth}` : 'Threshold not crossed in range'}</div></div>
        <div className="card"><div className="kpi-label">Users at end of range</div><div className="kpi-value">{scenario.months[scenario.months.length - 1]?.projectedUsers ?? '—'}</div><div className="kpi-sub">from {sim.currentBillableUsers} today</div></div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-head"><h2>Scenario forecast</h2></div>
        <ForecastChart months={scenario.months} currency={sim.currency} height={320} />
        <p className="muted" title="Atlassian Marketplace annual licences are typically priced at 10× the monthly rate.">
          Monthly subscriptions are annualised as monthly × 12 (e.g. {money(100, sim.currency)}/mo → {money(monthlyToAnnual(100), sim.currency)}/yr).
          Switching to an annual Marketplace licence typically costs 10× monthly ({money(marketplaceAnnualEquivalent(100), sim.currency)}), saving two months.
          Apps without a renewal date are budgeted in the current month.
        </p>
      </div>

      <div className="card">
        <div className="card-head"><h2>Month by month</h2></div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Month</th><th className="num">Projected users</th><th className="num">Base renewals</th><th className="num">Tier jump</th><th className="num">Cumulative</th><th className="num">Renewing apps</th></tr></thead>
            <tbody>
              {scenario.months.map((m) => (
                <tr key={m.monthKey}>
                  <td>{m.label}</td>
                  <td className="num">{m.projectedUsers}</td>
                  <td className="num">{money(m.baseRenewalCost, sim.currency)}</td>
                  <td className="num">{m.tierJumpCost ? money(m.tierJumpCost, sim.currency) : '—'}</td>
                  <td className="num">{money(m.cumulativeSpend, sim.currency)}</td>
                  <td className="num">{m.renewals.length}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
