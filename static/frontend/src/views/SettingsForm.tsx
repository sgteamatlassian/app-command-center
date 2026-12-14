import { useState } from 'react';
import type { ForecastSettings } from '@shared/types';
import { api } from '../api';
import type { ViewProps } from './CommandCenter';

export default function SettingsForm({ data, reload, setNotice }: ViewProps) {
  const [form, setForm] = useState<ForecastSettings>(data.settings);
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<ForecastSettings>) => setForm((f) => ({ ...f, ...patch }));

  const save = async () => {
    setSaving(true);
    try {
      const saved = await api.updateForecastSettings(form);
      setForm(saved);
      setNotice({ tone: 'success', text: 'Forecast settings saved.' });
      await reload();
    } catch (e) {
      setNotice({ tone: 'error', text: e instanceof Error ? e.message : String(e) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="card">
      <div className="form-grid">
        <label className="field">
          Currency
          <select className="select" value={form.currency} onChange={(e) => set({ currency: e.target.value as ForecastSettings['currency'] })}>
            <option value="USD">USD</option>
            <option value="EUR">EUR</option>
          </select>
          <span className="hint">Display only; costs are not converted.</span>
        </label>
        <label className="field">
          Current billable users
          <input className="input" type="number" min={0} value={form.currentBillableUsers} onChange={(e) => set({ currentBillableUsers: Number(e.target.value) })} />
        </label>
        <label className="field">
          Monthly seat growth (%)
          <input className="input" type="number" step={0.1} value={form.monthlySeatGrowthPct} onChange={(e) => set({ monthlySeatGrowthPct: Number(e.target.value) })} />
          <span className="hint">1.5 means +1.5% per month, compounded.</span>
        </label>
        <label className="field">
          Tier step threshold (users)
          <input className="input" type="number" min={1} value={form.tierStepThresholdUsers} onChange={(e) => set({ tierStepThresholdUsers: Number(e.target.value) })} />
          <span className="hint">e.g. 500 for the 500 → 1,000 user band jump.</span>
        </label>
        <label className="field">
          KPI scope
          <select className="select" value={form.kpiScope} onChange={(e) => set({ kpiScope: e.target.value as ForecastSettings['kpiScope'] })}>
            <option value="visible_only">Visible apps only (default)</option>
            <option value="all_paid">All paid apps, including hidden</option>
          </select>
          <span className="hint">Applies to KPI cards, the forecast chart and the category donut.</span>
        </label>
      </div>
      <div className="toolbar" style={{ marginTop: 16 }}>
        <button className="btn btn-primary" onClick={() => void save()} disabled={saving}>{saving ? 'Saving…' : 'Save settings'}</button>
        <button className="btn" onClick={() => setForm(data.settings)} disabled={saving}>Discard</button>
      </div>
    </div>
  );
}
