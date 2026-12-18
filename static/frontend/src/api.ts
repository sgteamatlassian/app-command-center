import { invoke } from '@forge/bridge';
import type {
  AccessGroup,
  AccessSettings,
  AccessUser,
  AppEdit,
  DashboardPayload,
  ForecastSettings,
  ImportHistoryEntry,
  ImportResult,
  Product,
} from '@shared/types';

type ResolverResponse<T> = { ok: true; data: T } | { ok: false; error: string; forbidden?: boolean };

export class ApiError extends Error {
  constructor(message: string, readonly forbidden = false) {
    super(message);
  }
}

/** The command center (Confluence or Jira) that every call is made for. */
let activeProduct: Product = 'confluence';
export function setActiveProduct(p: Product) {
  activeProduct = p;
}

async function call<T>(name: string, payload?: Record<string, unknown>): Promise<T> {
  const res = (await invoke(name, { product: activeProduct, ...payload })) as ResolverResponse<T> | undefined;
  if (!res) throw new ApiError('No response from the app backend.');
  if (!res.ok) throw new ApiError(res.error, res.forbidden);
  return res.data;
}

export const api = {
  getDashboard: () => call<DashboardPayload>('getDashboard'),
  getImportHistory: () => call<ImportHistoryEntry[]>('getImportHistory'),
  getSampleTemplate: () => call<string>('getSampleTemplate'),
  importCsv: (csv: string, fileName: string) => call<ImportResult>('importCsv', { csv, fileName }),
  saveAppEdits: (edits: AppEdit[]) => call<{ saved: number }>('saveAppEdits', { edits }),
  bulkUpdateVisibility: (mode: 'showAllPaid' | 'hideFree' | 'show' | 'hide', appKeys: string[] = []) =>
    call<{ updated: number }>('bulkUpdateVisibility', { mode, appKeys }),
  updateForecastSettings: (settings: Partial<ForecastSettings>) =>
    call<ForecastSettings>('updateForecastSettings', { settings }),
  loadSampleData: () => call<{ loaded: number }>('loadSampleData'),
  resetData: () => call<{ deleted: number }>('resetData'),
  exportCsv: (costCenter: string) => call<string>('exportCsv', { costCenter }),
  getAccessSettings: () => call<AccessSettings>('getAccessSettings'),
  updateAccessSettings: (access: Pick<AccessSettings, 'users' | 'groups'>) =>
    call<AccessSettings>('updateAccessSettings', { access }),
  searchUsers: (query: string) => call<AccessUser[]>('searchUsers', { query }),
  searchGroups: (query: string) => call<AccessGroup[]>('searchGroups', { query }),
};

/** Triggers a browser download of a text file from inside the Custom UI iframe. */
export function downloadText(fileName: string, text: string, mime = 'text/csv;charset=utf-8') {
  const blob = new Blob(['﻿', text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
