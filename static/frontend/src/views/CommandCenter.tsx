import { useCallback, useEffect, useRef, useState } from 'react';
import { PRODUCT_LABELS, isProduct, type DashboardPayload, type Product } from '@shared/types';
import { ApiError, api, downloadText, setActiveProduct } from '../api';
import Sidebar, { type Section } from '../components/Sidebar';
import Overview from './Overview';
import CostForecasting from './CostForecasting';
import Renewals from './Renewals';
import UpdateTracker from './UpdateTracker';
import Vendors from './Vendors';
import ImportSettings, { type ImportTab } from './ImportSettings';

export interface Notice {
  tone: 'success' | 'error' | 'info' | 'warning';
  text: string;
}

const PRODUCT_STORAGE_KEY = 'app-command-center.product';

function initialProduct(): Product {
  try {
    const saved = window.localStorage.getItem(PRODUCT_STORAGE_KEY);
    if (isProduct(saved)) return saved;
  } catch {
    // Storage can be unavailable in the iframe; fall back to Confluence.
  }
  return 'confluence';
}

export default function CommandCenter() {
  const [product, setProduct] = useState<Product>(() => {
    const p = initialProduct();
    setActiveProduct(p);
    return p;
  });
  const productRef = useRef(product);
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [noAccess, setNoAccess] = useState<string | null>(null);
  const [section, setSection] = useState<Section>('overview');
  const [importTab, setImportTab] = useState<ImportTab>('import');
  const [notice, setNotice] = useState<Notice | null>(null);

  const reload = useCallback(async () => {
    const requested = productRef.current;
    try {
      const next = await api.getDashboard();
      // Ignore a response for the other command center if the user switched meanwhile.
      if (requested !== productRef.current) return;
      setData(next);
      setLoadError(null);
      setNoAccess(null);
    } catch (e) {
      if (requested !== productRef.current) return;
      if (e instanceof ApiError && e.forbidden) setNoAccess(e.message);
      else setLoadError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const switchProduct = (p: Product) => {
    if (p === productRef.current) return;
    productRef.current = p;
    setActiveProduct(p);
    setProduct(p);
    setData(null);
    setLoadError(null);
    setNotice(null);
    try {
      window.localStorage.setItem(PRODUCT_STORAGE_KEY, p);
    } catch {
      // Not remembered; harmless.
    }
    void reload();
  };

  const navigate = (s: Section, tab?: ImportTab) => {
    if (s !== section) setNotice(null);
    setSection(s);
    if (tab) setImportTab(tab);
    window.scrollTo({ top: 0 });
  };

  const exportReport = async (costCenter = '') => {
    try {
      const csv = await api.exportCsv(costCenter);
      downloadText(`app-command-center-${product}-report-${new Date().toISOString().slice(0, 10)}.csv`, csv);
      setNotice({ tone: 'success', text: 'Report exported (visible apps only).' });
    } catch (e) {
      setNotice({ tone: 'error', text: `Export failed: ${e instanceof Error ? e.message : e}` });
    }
  };

  if (noAccess) {
    return (
      <main className="main">
        <div className="card empty">
          <h2>App Command Center</h2>
          <p className="subtitle">{noAccess}</p>
        </div>
      </main>
    );
  }

  let body: React.ReactNode;
  if (loadError) {
    body = (
      <div className="banner banner-error">
        <span>Could not load App Command Center: {loadError}</span>
        <button className="btn" onClick={() => void reload()}>Retry</button>
      </div>
    );
  } else if (!data) {
    body = <div className="center">Loading the {PRODUCT_LABELS[product]} command center…</div>;
  } else {
    const common = { data, reload, setNotice };
    body = {
      overview: <Overview {...common} navigate={navigate} exportReport={exportReport} />,
      forecast: <CostForecasting {...common} />,
      renewals: <Renewals {...common} />,
      updates: <UpdateTracker {...common} />,
      vendors: <Vendors {...common} />,
      import: <ImportSettings {...common} tab={importTab} setTab={setImportTab} navigate={navigate} />,
    }[section];
  }

  return (
    <div className="layout">
      <Sidebar active={section} onSelect={(s) => navigate(s)} product={product} onProduct={switchProduct} />
      <main className="main">
        <div className={`product-eyebrow product-${product}`}>{PRODUCT_LABELS[product]} command center</div>
        {notice && (
          <div className={`banner banner-${notice.tone}`} role="status">
            <span>{notice.text}</span>
            <button className="btn btn-subtle" onClick={() => setNotice(null)} aria-label="Dismiss">✕</button>
          </div>
        )}
        {body}
      </main>
    </div>
  );
}

export interface ViewProps {
  data: DashboardPayload;
  reload: () => Promise<void>;
  setNotice: (n: Notice | null) => void;
}
