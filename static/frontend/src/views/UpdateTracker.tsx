import type { UpdateStatus } from '@shared/types';
import { UpdateLozenge, StatusLozenge } from '../components/Lozenge';
import type { ViewProps } from './CommandCenter';

const GROUPS: { status: UpdateStatus; title: string; help: string }[] = [
  { status: 'Scope Update Pending', title: 'Scope approvals pending', help: 'The vendor added new permission scopes. A site admin must review and approve the update in Atlassian Administration → Apps.' },
  { status: 'Connect -> Forge Migration', title: 'Connect → Forge migrations', help: 'Legacy Connect apps. Confirm the vendor’s Forge migration path and timeline before Connect end-of-support.' },
  { status: 'Update Available', title: 'Major version / edition changes', help: 'A major version or edition change flagged by an admin or the CSV import.' },
];

export default function UpdateTracker({ data }: ViewProps) {
  const apps = data.apps.filter((a) => a.visible);
  const upToDate = apps.filter((a) => a.updateStatus === 'Up to Date').length;
  return (
    <>
      <header className="page-header">
        <div>
          <h1>Update &amp; Scope Tracker</h1>
          <p className="subtitle">Cloud apps update automatically; this tracks the governance steps that still need a human. {upToDate} of {apps.length} visible apps are up to date.</p>
        </div>
      </header>
      {GROUPS.map((g) => {
        const items = apps.filter((a) => a.updateStatus === g.status);
        return (
          <div className="card" key={g.status} style={{ marginBottom: 16 }}>
            <div className="card-head">
              <h2>{g.title} <span className="muted">({items.length})</span></h2>
              <UpdateLozenge status={g.status} />
            </div>
            <p className="muted" style={{ marginTop: 0 }}>{g.help}</p>
            {items.length === 0 ? (
              <p className="muted">Nothing outstanding.</p>
            ) : (
              <table className="table">
                <thead><tr><th>App</th><th>Platform</th><th>Status</th><th>Owner</th><th>Cost center</th><th>Notes</th></tr></thead>
                <tbody>
                  {items.map((a) => (
                    <tr key={a.appKey}>
                      <td><div className="app-name">{a.name}</div><div className="muted">{a.vendor}</div></td>
                      <td>{a.platform}</td>
                      <td><StatusLozenge status={a.status} /></td>
                      <td>{a.owner || <span className="muted">Unassigned</span>}</td>
                      <td>{a.costCenter || '—'}</td>
                      <td className="muted">{a.notes || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        );
      })}
    </>
  );
}
