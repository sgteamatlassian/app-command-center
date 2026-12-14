import { useState } from 'react';
import { DEFAULT_INVENTORY_COLUMNS, INVENTORY_COLUMNS, sanitizeColumns, type InventoryColumnKey } from '@shared/columns';
import { api } from '../api';
import type { ViewProps } from './CommandCenter';

const labelOf = (k: InventoryColumnKey) => INVENTORY_COLUMNS.find((c) => c.key === k)!.label;

/** Admin picker for which inventory table columns everyone sees, and in what order. */
export default function ColumnsPanel({ data, reload, setNotice }: ViewProps) {
  const saved = sanitizeColumns(data.settings.inventoryColumns);
  const [selected, setSelected] = useState<InventoryColumnKey[]>(saved);
  const [saving, setSaving] = useState(false);
  const dirty = selected.join() !== saved.join();
  const hidden = INVENTORY_COLUMNS.filter((c) => !selected.includes(c.key));

  const toggle = (k: InventoryColumnKey) =>
    setSelected((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]));
  const move = (i: number, d: -1 | 1) =>
    setSelected((s) => {
      const j = i + d;
      if (j < 1 || j >= s.length) return s; // "App Name & Vendor" stays first
      const next = [...s];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const save = async () => {
    setSaving(true);
    try {
      await api.updateForecastSettings({ ...data.settings, inventoryColumns: selected });
      setNotice({ tone: 'success', text: 'Table columns saved.' });
      await reload();
    } catch (e) {
      setNotice({ tone: 'error', text: e instanceof Error ? e.message : String(e) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>Inventory table columns</h2>
      <p className="muted" style={{ marginTop: 0 }}>
        Choose which columns the App Subscription &amp; Status Inventory shows, and their order. This applies to everyone who can see the app.
      </p>
      <div className="columns-picker">
        <div>
          <h3>Shown</h3>
          <ul className="column-list">
            {selected.map((k, i) => (
              <li key={k}>
                <label>
                  <input type="checkbox" checked disabled={k === 'name'} onChange={() => toggle(k)} />
                  {labelOf(k)}
                  {k === 'name' && <span className="muted"> (always shown)</span>}
                </label>
                {k !== 'name' && (
                  <span className="toolbar">
                    <button className="btn btn-icon" aria-label={`Move ${labelOf(k)} up`} disabled={i <= 1} onClick={() => move(i, -1)}>↑</button>
                    <button className="btn btn-icon" aria-label={`Move ${labelOf(k)} down`} disabled={i >= selected.length - 1} onClick={() => move(i, 1)}>↓</button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3>Available</h3>
          {hidden.length === 0 ? (
            <p className="muted">All columns are shown.</p>
          ) : (
            <ul className="column-list">
              {hidden.map((c) => (
                <li key={c.key}>
                  <label>
                    <input type="checkbox" checked={false} onChange={() => toggle(c.key)} />
                    {c.label}
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div className="toolbar" style={{ marginTop: 16 }}>
        <button className="btn btn-primary" onClick={() => void save()} disabled={saving || !dirty}>{saving ? 'Saving…' : 'Save columns'}</button>
        <button className="btn" onClick={() => setSelected(saved)} disabled={saving || !dirty}>Discard</button>
        <button className="btn" onClick={() => setSelected([...DEFAULT_INVENTORY_COLUMNS])} disabled={saving}>Reset to default</button>
      </div>
    </div>
  );
}
