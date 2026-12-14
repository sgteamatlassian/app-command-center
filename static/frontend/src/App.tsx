import { useEffect, useState } from 'react';
import { view } from '@forge/bridge';
import CommandCenter from './views/CommandCenter';
import SnapshotMacro from './views/SnapshotMacro';

export default function App() {
  const [moduleKey, setModuleKey] = useState<string | null>(null);

  useEffect(() => {
    view
      .getContext()
      .then((ctx) => setModuleKey(ctx.moduleKey))
      .catch(() => setModuleKey('app-command-center-page'));
  }, []);

  if (!moduleKey) return <div className="center">Loading…</div>;
  return moduleKey === 'app-command-center-snapshot' ? <SnapshotMacro /> : <CommandCenter />;
}
