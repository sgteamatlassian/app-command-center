import { useMemo, useState } from 'react';
import { CATEGORIES, UPDATE_STATUSES, type AppEdit, type AppSubscriptionRecord, type ImportResult } from '@shared/types';
import { isPaid } from '@shared/forecast';
import { api } from '../api';
import { money } from '../format';
import { Lozenge } from '../components/Lozenge';
import type { ViewProps } from './CommandCenter';

type Filter = 'all' | 'visible' | 'hidden' | 'paid' | 'free' | 'new';
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'visible', label: 'Visible' },
  { key: 'hidden', label: 'Hidden' },
  { key: 'paid', label: 'Paid Only' },
  { key: 'free', label: 'Free ($0)' },
  { key: 'new', label: 'New in Last CSV' },
];
type EditableField = Exclude<keyof AppEdit, 'appKey'>;

export default function EditingView({ data, reload, setNotice, lastResult }: ViewProps & { lastResult: ImportResult | null }) {
  const { apps, settings } = data;
  const newKeys = useMemo(() => new Set(lastResult?.newAppKeys ?? apps.filter((a) => a.isNewInLastImport).map((a) => a.appKey)), [apps, lastResult]);
  const [edits, setEdits] = useState<Map<string, AppEdit>>(new Map());
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<Filter>(newKeys.size > 0 && lastResult ? 'new' : 'all');
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);

  const merged = (a: AppSubscriptionRecord): AppSubscriptionRecord => ({ ...a, ...(edits.get(a.appKey) ?? {}) }) as AppSubscriptionRecord;

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return apps
      .map(merged)
      .filter((a) => {
        switch (filter) {
          case 'visible': return a.visible;
          case 'hidden': return !a.visible;
          case 'paid': return isPaid(a);
          case 'free': return !isPaid(a);
          case 'new': return newKeys.has(a.appKey);
          default: return true;
        }
      })
      .filter((a) => !q || [a.name, a.vendor, a.appKey, a.owner, a.costCenter, a.appVersion ?? ''].some((v) => v.toLowerCase().includes(q)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apps, edits, filter, query, newKeys]);

  const original = useMemo(() => new Map(apps.map((a) => [a.appKey, a])), [apps]);

  /** Stage a change, dropping fields that return to their stored value. */
  const stage = (appKey: string, patch: Partial<AppEdit>) => {
    setEdits((prev) => {
      const next = new Map(prev);
      const orig = original.get(appKey);
      if (!orig) return prev;
      const edit: AppEdit = { ...(next.get(appKey) ?? { appKey }), ...patch };
      for (const k of Object.keys(edit) as (keyof AppEdit)[]) {
        if (k !== 'appKey' && (edit[k] ?? '') === (orig[k as keyof AppSubscriptionRecord] ?? '')) delete edit[k];
      }
      if (Object.keys(edit).length > 1) next.set(appKey, edit);
      else next.delete(appKey);
      return next;
    });
  };

  const stageVisibility = (keys: Iterable<string>, visible: boolean) => {
    for (const k of keys) stage(k, { visible });
  };

  const dirtyCount = edits.size;
  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.appKey));

  const save = async () => {
    setSaving(true);
    try {
      const { saved } = await api.saveAppEdits([...edits.values()]);
      setEdits(new Map());
      setSelected(new Set());
      setNotice({ tone: 'success', text: `Saved changes to ${saved} app(s).` });
      await reload();
    } catch (e) {
      setNotice({ tone: 'error', text: e instanceof Error ? e.message : String(e) });
    } finally {
      setSaving(false);
    }
  };

  const text = (a: AppSubscriptionRecord, field: EditableField & ('costCenter' | 'owner' | 'notes' | 'appVersion'), placeholder: string) => (
    <input className="input" value={a[field] ?? ''} placeholder={placeholder} onChange={(e) => stage(a.appKey, { [field]: e.target.value })} aria-label={`${placeholder} for ${a.name}`} />
  );

  // Shown above and below the table: Forge sizes the iframe to its content, so a sticky bar cannot follow the viewport.
  const dirtyBar =
    dirtyCount > 0 ? (
      <div className="dirty-bar" role="status">
        <span>{dirtyCount} unsaved change{dirtyCount === 1 ? '' : 's'}</span>
        <div className="toolbar">
          <button className="btn" onClick={() => setEdits(new Map())} disabled={saving}>Discard</button>
          <button className="btn btn-primary" onClick={() => void save()} disabled={saving}>{saving ? 'Saving…' : 'Save Changes'}</button>
        </div>
      </div>
    ) : null;

  return (
    <div className="card">
      <div className="card-head">
        <h2>Editing View — visibility &amp; metadata</h2>
        <span className="muted">{apps.filter((a) => merged(a).visible).length} of {apps.length} visible</span>
      </div>

      <div className="toolbar" style={{ marginBottom: 12 }}>
        <input className="input" style={{ minWidth: 260 }} placeholder="Search name, vendor, appKey, owner, cost center" value={query} onChange={(e) => setQuery(e.target.value)} />
        {FILTERS.map((f) => (
          <button key={f.key} className={`pill ${filter === f.key ? 'active' : ''}`} onClick={() => setFilter(f.key)}>
            {f.label}{f.key === 'new' ? ` · ${newKeys.size}` : ''}
          </button>
        ))}
      </div>

      <div className="toolbar" style={{ marginBottom: 12 }}>
        <button className="btn" onClick={() => stageVisibility(apps.filter(isPaid).map((a) => a.appKey), true)}>Show All Paid</button>
        <button className="btn" onClick={() => stageVisibility(apps.filter((a) => !isPaid(a)).map((a) => a.appKey), false)}>Hide Free ($0) Apps</button>
        <button className="btn" disabled={!selected.size} onClick={() => stageVisibility(selected, true)}>Show Selected</button>
        <button className="btn" disabled={!selected.size} onClick={() => stageVisibility(selected, false)}>Hide Selected</button>
        {selected.size > 0 && <span className="muted">{selected.size} selected</span>}
      </div>

      {dirtyBar}

      <div className="table-wrap">
        <table className="table edit-table">
          <thead>
            <tr>
              <th><input type="checkbox" checked={allSelected} aria-label="Select all" onChange={() => setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.appKey)))} /></th>
              <th>Visible</th>
              <th>App</th>
              <th>Version</th>
              <th className="num">Annual cost</th>
              <th>Cost center</th>
              <th>Owner</th>
              <th>Category</th>
              <th>Update status</th>
              <th>Notes</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => {
              const orig = original.get(a.appKey)!;
              return (
                <tr key={a.appKey} className={edits.has(a.appKey) ? 'row-dirty' : ''}>
                  <td>
                    <input type="checkbox" checked={selected.has(a.appKey)} aria-label={`Select ${a.name}`} onChange={() => setSelected((s) => { const n = new Set(s); if (n.has(a.appKey)) n.delete(a.appKey); else n.add(a.appKey); return n; })} />
                  </td>
                  <td>
                    <button className={`switch ${a.visible ? 'on' : ''}`} role="switch" aria-checked={a.visible} aria-label={`Visible: ${a.name}`} onClick={() => stage(a.appKey, { visible: !a.visible })} />
                  </td>
                  <td style={{ minWidth: 200 }}>
                    <div className="app-name">
                      {a.name}{' '}
                      {newKeys.has(a.appKey) && <Lozenge tone="info">New</Lozenge>}{' '}
                      {orig.visibilityLocked && <Lozenge tone="neutral">Locked</Lozenge>}
                    </div>
                    <div className="muted">{a.vendor} · {a.appKey}</div>
                  </td>
                  <td style={{ minWidth: 90 }}>{text(a, 'appVersion', 'Version')}</td>
                  <td className="num">{money(a.currentAnnualCost, settings.currency)}</td>
                  <td>{text(a, 'costCenter', 'Cost center')}</td>
                  <td>{text(a, 'owner', 'Owner')}</td>
                  <td>
                    <select className="select" value={a.category} onChange={(e) => stage(a.appKey, { category: e.target.value as AppSubscriptionRecord['category'] })}>
                      {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                    </select>
                  </td>
                  <td>
                    <select className="select" value={a.updateStatus} onChange={(e) => stage(a.appKey, { updateStatus: e.target.value as AppSubscriptionRecord['updateStatus'] })}>
                      {UPDATE_STATUSES.map((u) => <option key={u} value={u}>{u === 'Connect -> Forge Migration' ? 'Connect → Forge Migration' : u}</option>)}
                    </select>
                  </td>
                  <td style={{ minWidth: 160 }}>{text(a, 'notes', 'Notes')}</td>
                </tr>
              );
            })}
            {rows.length === 0 && <tr><td colSpan={10} className="muted" style={{ textAlign: 'center', padding: 24 }}>No apps match.</td></tr>}
          </tbody>
        </table>
      </div>

      {dirtyBar}
    </div>
  );
}
