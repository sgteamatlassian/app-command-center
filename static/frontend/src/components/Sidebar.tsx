export type Section = 'overview' | 'forecast' | 'renewals' | 'updates' | 'vendors' | 'import';

const ITEMS: { key: Section; label: string; icon: string }[] = [
  { key: 'overview', label: 'Overview Dashboard', icon: '▦' },
  { key: 'forecast', label: 'Cost Forecasting', icon: '↗' },
  { key: 'renewals', label: 'License & Renewals', icon: '⏱' },
  { key: 'updates', label: 'Update & Scope Tracker', icon: '⟳' },
  { key: 'vendors', label: 'Vendors & Compliance', icon: '⛨' },
  { key: 'import', label: 'Import & Settings', icon: '⚙' },
];

export default function Sidebar({ active, onSelect }: { active: Section; onSelect: (s: Section) => void }) {
  return (
    <nav className="sidebar" aria-label="App Command Center">
      <div className="sidebar-title">
        <span className="sidebar-logo">AC</span> App Command Center
      </div>
      {ITEMS.map((item) => (
        <button
          key={item.key}
          className={`nav-item ${active === item.key ? 'active' : ''}`}
          onClick={() => onSelect(item.key)}
          aria-current={active === item.key ? 'page' : undefined}
        >
          <span className="nav-icon" aria-hidden>{item.icon}</span>
          {item.label}
        </button>
      ))}
    </nav>
  );
}
