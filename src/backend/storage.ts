// Typed repository over Forge KVS.

import { kvs, WhereConditions } from '@forge/kvs';
import { sanitizeColumns } from '../shared/columns';
import {
  DEFAULT_ACCESS,
  DEFAULT_SETTINGS,
  STORAGE_KEYS,
  type AccessSettings,
  type AppSubscriptionRecord,
  type ForecastSettings,
  type ImportHistoryEntry,
} from '../shared/types';

const BATCH_SIZE = 20;
const HISTORY_LIMIT = 20;

export const appStorageKey = (appKey: string) => `${STORAGE_KEYS.appPrefix}${appKey}`;

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export async function listApps(): Promise<AppSubscriptionRecord[]> {
  const apps: AppSubscriptionRecord[] = [];
  let cursor: string | undefined;
  do {
    let q = kvs.query().where('key', WhereConditions.beginsWith(STORAGE_KEYS.appPrefix)).limit(100);
    if (cursor) q = q.cursor(cursor);
    const page = await q.getMany<AppSubscriptionRecord>();
    for (const r of page.results) apps.push(r.value);
    cursor = page.nextCursor;
  } while (cursor);
  return apps;
}

export async function getApp(appKey: string): Promise<AppSubscriptionRecord | undefined> {
  return kvs.get<AppSubscriptionRecord>(appStorageKey(appKey));
}

export async function saveApps(records: AppSubscriptionRecord[]): Promise<void> {
  for (const group of chunk(records, BATCH_SIZE)) {
    const res = await kvs.batchSet(group.map((r) => ({ key: appStorageKey(r.appKey), value: r })));
    if (res.failedKeys.length) {
      throw new Error(`Failed to save ${res.failedKeys.length} app record(s).`);
    }
  }
}

export async function deleteAllApps(): Promise<number> {
  const apps = await listApps();
  for (const group of chunk(apps, BATCH_SIZE)) {
    await kvs.batchDelete(group.map((a) => ({ key: appStorageKey(a.appKey) })));
  }
  return apps.length;
}

export async function getSettings(): Promise<ForecastSettings> {
  const stored = await kvs.get<Partial<ForecastSettings>>(STORAGE_KEYS.settings);
  const merged = { ...DEFAULT_SETTINGS, ...(stored ?? {}) };
  return { ...merged, inventoryColumns: sanitizeColumns(merged.inventoryColumns) };
}

export async function saveSettings(settings: ForecastSettings): Promise<void> {
  await kvs.set(STORAGE_KEYS.settings, settings);
}

export async function getImportHistory(): Promise<ImportHistoryEntry[]> {
  return (await kvs.get<ImportHistoryEntry[]>(STORAGE_KEYS.importHistory)) ?? [];
}

export async function appendImportHistory(entry: ImportHistoryEntry): Promise<void> {
  const history = await getImportHistory();
  await kvs.set(STORAGE_KEYS.importHistory, [entry, ...history].slice(0, HISTORY_LIMIT));
}

export async function clearImportHistory(): Promise<void> {
  await kvs.delete(STORAGE_KEYS.importHistory);
}

export async function getAccessSettings(): Promise<AccessSettings> {
  const stored = await kvs.get<Partial<AccessSettings>>(STORAGE_KEYS.access);
  return { ...DEFAULT_ACCESS, ...(stored ?? {}) };
}

export async function saveAccessSettings(access: AccessSettings): Promise<void> {
  await kvs.set(STORAGE_KEYS.access, access);
}
