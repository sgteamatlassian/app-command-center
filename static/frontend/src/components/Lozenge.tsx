import type { AppStatus, UpdateStatus } from '@shared/types';
import type { Health } from '@shared/forecast';

type Tone = 'success' | 'warning' | 'danger' | 'info' | 'discovery' | 'neutral';

export function Lozenge({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return <span className={`lozenge loz-${tone}`}>{children}</span>;
}

const STATUS_TONE: Record<AppStatus, Tone> = {
  Active: 'success',
  'Action Required': 'warning',
  'Migration Required': 'danger',
  Free: 'neutral',
  Inactive: 'neutral',
};

const UPDATE_TONE: Record<UpdateStatus, Tone> = {
  'Up to Date': 'success',
  'Update Available': 'discovery',
  'Scope Update Pending': 'warning',
  'Connect -> Forge Migration': 'info',
};

export const HEALTH_TONE: Record<Health, Tone> = { Optimal: 'success', Warning: 'warning', Critical: 'danger' };

export const StatusLozenge = ({ status }: { status: AppStatus }) => <Lozenge tone={STATUS_TONE[status]}>{status}</Lozenge>;
export const UpdateLozenge = ({ status }: { status: UpdateStatus }) => (
  <Lozenge tone={UPDATE_TONE[status]}>{status === 'Connect -> Forge Migration' ? 'Connect → Forge' : status}</Lozenge>
);
