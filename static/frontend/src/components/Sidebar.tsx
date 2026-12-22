import { PRODUCTS, PRODUCT_LABELS, type Product } from '@shared/types';

export type Section = 'overview' | 'forecast' | 'renewals' | 'updates' | 'vendors' | 'import';

const ITEMS: { key: Section; label: string; icon: string }[] = [
  { key: 'overview', label: 'Overview Dashboard', icon: '▦' },
  { key: 'forecast', label: 'Cost Forecasting', icon: '↗' },
  { key: 'renewals', label: 'License & Renewals', icon: '⏱' },
  { key: 'updates', label: 'Update & Scope Tracker', icon: '⟳' },
  { key: 'vendors', label: 'Vendors & Compliance', icon: '⛨' },
  { key: 'import', label: 'Import & Settings', icon: '⚙' },
];

export default function Sidebar({
  active,
  onSelect,
  product,
  onProduct,
}: {
  active: Section;
  onSelect: (s: Section) => void;
  product: Product;
  onProduct: (p: Product) => void;
}) {
  return (
    <nav className="sidebar" aria-label="App Command Center">
      <div className="sidebar-title">
        <img className="sidebar-logo" src="./icon.png" alt="" /> App Command Center
      </div>
      <div className="product-switch" role="tablist" aria-label="Command center">
        {PRODUCTS.map((p) => (
          <button
            key={p}
            role="tab"
            aria-selected={product === p}
            className={`product-tab ${product === p ? 'active' : ''}`}
            onClick={() => onProduct(p)}
          >
            {PRODUCT_LABELS[p]}
          </button>
        ))}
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
