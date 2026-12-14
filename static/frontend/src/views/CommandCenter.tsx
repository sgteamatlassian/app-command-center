import { useCallback, useEffect, useState } from 'react';
import type { DashboardPayload } from '@shared/types';
import { ApiError, api, downloadText } from '../api';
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

export default function CommandCenter() {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [noAccess, setNoAccess] = useState<string | null>(null);
  const [section, setSection] = useState<Section>('overview');
  const [importTab, setImportTab] = useState<ImportTab>('import');
  const [notice, setNotice] = useState<Notice | null>(null);

  const reload = useCallback(async () => {
    try {
      setData(await api.getDashboard());
      setLoadError(null);
      setNoAccess(null);
    } catch (e) {
      if (e instanceof ApiError && e.forbidden) setNoAccess(e.message);
      else setLoadError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const navigate = (s: Section, tab?: ImportTab) => {
    if (s !== section) setNotice(null);
    setSection(s);
    if (tab) setImportTab(tab);
    window.scrollTo({ top: 0 });
  };

  const exportReport = async (costCenter = '') => {
    try {
      const csv = await api.exportCsv(costCenter);
      downloadText(`app-command-center-report-${new Date().toISOString().slice(0, 10)}.csv`, csv);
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
    body = <div className="center">Loading App Command Center…</div>;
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
      <Sidebar active={section} onSelect={(s) => navigate(s)} />
      <main className="main">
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
