import { useEffect, useMemo, useRef, useState } from 'react';
import type { AccessGroup, AccessSettings, AccessUser } from '@shared/types';
import { formatUtcTimestamp } from '@shared/forecast';
import { api } from '../api';
import type { ViewProps } from './CommandCenter';

type Draft = Pick<AccessSettings, 'users' | 'groups'>;

function useDebouncedSearch<T>(query: string, search: (q: string) => Promise<T[]>, minLength: number) {
  const [results, setResults] = useState<T[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  useEffect(() => {
    const q = query.trim();
    if (q.length < minLength) {
      setResults([]);
      setError(null);
      return;
    }
    const id = ++seq.current;
    setLoading(true);
    const t = setTimeout(() => {
      search(q)
        .then((r) => id === seq.current && (setResults(r), setError(null)))
        .catch((e) => id === seq.current && setError(e instanceof Error ? e.message : String(e)))
        .finally(() => id === seq.current && setLoading(false));
    }, 300);
    return () => clearTimeout(t);
  }, [query, search, minLength]);
  return { results, loading, error };
}

const sameDraft = (a: Draft, b: Draft) =>
  JSON.stringify([a.users.map((u) => u.accountId).sort(), a.groups.map((g) => g.groupId || g.name).sort()]) ===
  JSON.stringify([b.users.map((u) => u.accountId).sort(), b.groups.map((g) => g.groupId || g.name).sort()]);

export default function AccessPanel({ setNotice }: ViewProps) {
  const [saved, setSaved] = useState<AccessSettings | null>(null);
  const [draft, setDraft] = useState<Draft>({ users: [], groups: [] });
  const [userQuery, setUserQuery] = useState('');
  const [groupQuery, setGroupQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getAccessSettings()
      .then((a) => {
        setSaved(a);
        setDraft({ users: a.users, groups: a.groups });
      })
      .catch((e) => setLoadError(e instanceof Error ? e.message : String(e)));
  }, []);

  const users = useDebouncedSearch<AccessUser>(userQuery, api.searchUsers, 2);
  const groups = useDebouncedSearch<AccessGroup>(groupQuery, api.searchGroups, 1);
  const dirty = useMemo(() => !!saved && !sameDraft(saved, draft), [saved, draft]);

  const addUser = (u: AccessUser) => {
    if (!draft.users.some((x) => x.accountId === u.accountId)) setDraft((d) => ({ ...d, users: [...d.users, u] }));
    setUserQuery('');
  };
  const addGroup = (g: AccessGroup) => {
    if (!draft.groups.some((x) => (x.groupId || x.name) === (g.groupId || g.name))) setDraft((d) => ({ ...d, groups: [...d.groups, g] }));
    setGroupQuery('');
  };

  const save = async () => {
    setSaving(true);
    try {
      const next = await api.updateAccessSettings(draft);
      setSaved(next);
      setDraft({ users: next.users, groups: next.groups });
      setNotice({ tone: 'success', text: 'Access settings saved.' });
    } catch (e) {
      setNotice({ tone: 'error', text: e instanceof Error ? e.message : String(e) });
    } finally {
      setSaving(false);
    }
  };

  if (loadError) return <div className="banner banner-error">Could not load access settings: {loadError}</div>;
  if (!saved) return <div className="card muted">Loading access settings…</div>;

  const grantedCount = draft.users.length + draft.groups.length;

  return (
    <div className="stack">
      <div className="card">
        <div className="card-head"><h2>Who can see App Command Center</h2></div>
        <p style={{ marginTop: 0 }}>
          <b>Confluence administrators</b> always have full access. {grantedCount === 0
            ? 'Nobody else can currently see the dashboard, the snapshot macro or exports.'
            : 'The users and groups below can also view the dashboard, the snapshot macro and export the report. They cannot import data or change settings.'}{' '}
          This list covers both the Confluence and the Jira command center.
        </p>
        <p className="muted" style={{ marginBottom: 0 }}>
          The App Command Center entry still appears in the Apps menu for everyone; people without access see a “no access” message and no data. Access is checked on the server for every request.
          {saved.updatedAt && <> Last changed {formatUtcTimestamp(saved.updatedAt)}.</>}
        </p>
        {dirty && (
          <div className="dirty-bar" role="status">
            <span>Unsaved access changes</span>
            <div className="toolbar">
              <button className="btn" onClick={() => setDraft({ users: saved.users, groups: saved.groups })} disabled={saving}>Discard</button>
              <button className="btn btn-primary" onClick={() => void save()} disabled={saving}>{saving ? 'Saving…' : 'Save access'}</button>
            </div>
          </div>
        )}
      </div>

      <div className="grid-2" style={{ marginBottom: 0 }}>
        <div className="card">
          <div className="card-head"><h2>Users <span className="muted">({draft.users.length})</span></h2></div>
          <input className="input" style={{ width: '100%' }} placeholder="Search people by name (2+ letters)" value={userQuery} onChange={(e) => setUserQuery(e.target.value)} aria-label="Search users" />
          <SearchResults
            loading={users.loading}
            error={users.error}
            query={userQuery}
            minLength={2}
            items={users.results.map((u) => ({ key: u.accountId, label: u.displayName, added: draft.users.some((x) => x.accountId === u.accountId), onAdd: () => addUser(u) }))}
          />
          <ul className="access-list">
            {draft.users.map((u) => (
              <li key={u.accountId}>
                <span>{u.displayName}</span>
                <button className="btn btn-subtle" onClick={() => setDraft((d) => ({ ...d, users: d.users.filter((x) => x.accountId !== u.accountId) }))} aria-label={`Remove ${u.displayName}`}>Remove</button>
              </li>
            ))}
            {draft.users.length === 0 && <li className="muted">No individual users granted.</li>}
          </ul>
        </div>

        <div className="card">
          <div className="card-head"><h2>Groups <span className="muted">({draft.groups.length})</span></h2></div>
          <input className="input" style={{ width: '100%' }} placeholder="Search Confluence groups" value={groupQuery} onChange={(e) => setGroupQuery(e.target.value)} aria-label="Search groups" />
          <SearchResults
            loading={groups.loading}
            error={groups.error}
            query={groupQuery}
            minLength={1}
            items={groups.results.map((g) => ({ key: g.groupId || g.name, label: g.name, added: draft.groups.some((x) => (x.groupId || x.name) === (g.groupId || g.name)), onAdd: () => addGroup(g) }))}
          />
          <ul className="access-list">
            {draft.groups.map((g) => (
              <li key={g.groupId || g.name}>
                <span>{g.name}</span>
                <button className="btn btn-subtle" onClick={() => setDraft((d) => ({ ...d, groups: d.groups.filter((x) => (x.groupId || x.name) !== (g.groupId || g.name)) }))} aria-label={`Remove ${g.name}`}>Remove</button>
              </li>
            ))}
            {draft.groups.length === 0 && <li className="muted">No groups granted.</li>}
          </ul>
        </div>
      </div>
    </div>
  );
}

function SearchResults({
  loading,
  error,
  query,
  minLength,
  items,
}: {
  loading: boolean;
  error: string | null;
  query: string;
  minLength: number;
  items: { key: string; label: string; added: boolean; onAdd: () => void }[];
}) {
  if (query.trim().length < minLength) return null;
  if (error) return <p className="muted" style={{ color: 'var(--danger)' }}>{error}</p>;
  if (loading && items.length === 0) return <p className="muted">Searching…</p>;
  if (items.length === 0) return <p className="muted">No matches.</p>;
  return (
    <ul className="search-results">
      {items.map((i) => (
        <li key={i.key}>
          <span>{i.label}</span>
          <button className="btn" disabled={i.added} onClick={i.onAdd}>{i.added ? 'Added' : 'Add'}</button>
        </li>
      ))}
    </ul>
  );
}
