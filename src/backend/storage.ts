// Typed repository over Forge KVS.

import { kvs, WhereConditions } from '@forge/kvs';
import { sanitizeColumns } from '../shared/columns';
import {
  DEFAULT_ACCESS,
  DEFAULT_SETTINGS,
  STORAGE_KEYS,
  productKeys,
  type AccessSettings,
  type AppSubscriptionRecord,
  type ForecastSettings,
  type ImportHistoryEntry,
  type Product,
} from '../shared/types';

const BATCH_SIZE = 20;
const HISTORY_LIMIT = 20;

export const appStorageKey = (product: Product, appKey: string) => `${productKeys(product).appPrefix}${appKey}`;

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export async function listApps(product: Product): Promise<AppSubscriptionRecord[]> {
  const apps: AppSubscriptionRecord[] = [];
  let cursor: string | undefined;
  do {
    let q = kvs.query().where('key', WhereConditions.beginsWith(productKeys(product).appPrefix)).limit(100);
    if (cursor) q = q.cursor(cursor);
    const page = await q.getMany<AppSubscriptionRecord>();
    for (const r of page.results) apps.push(r.value);
    cursor = page.nextCursor;
  } while (cursor);
  return apps;
}

export async function getApp(product: Product, appKey: string): Promise<AppSubscriptionRecord | undefined> {
  return kvs.get<AppSubscriptionRecord>(appStorageKey(product, appKey));
}

export async function saveApps(product: Product, records: AppSubscriptionRecord[]): Promise<void> {
  for (const group of chunk(records, BATCH_SIZE)) {
    const res = await kvs.batchSet(group.map((r) => ({ key: appStorageKey(product, r.appKey), value: r })));
    if (res.failedKeys.length) {
      throw new Error(`Failed to save ${res.failedKeys.length} app record(s).`);
    }
  }
}

export async function deleteAllApps(product: Product): Promise<number> {
  const apps = await listApps(product);
  for (const group of chunk(apps, BATCH_SIZE)) {
    await kvs.batchDelete(group.map((a) => ({ key: appStorageKey(product, a.appKey) })));
  }
  return apps.length;
}

export async function getSettings(product: Product): Promise<ForecastSettings> {
  const stored = await kvs.get<Partial<ForecastSettings>>(productKeys(product).settings);
  const merged = { ...DEFAULT_SETTINGS, ...(stored ?? {}) };
  return { ...merged, inventoryColumns: sanitizeColumns(merged.inventoryColumns) };
}

export async function saveSettings(product: Product, settings: ForecastSettings): Promise<void> {
  await kvs.set(productKeys(product).settings, settings);
}

export async function getImportHistory(product: Product): Promise<ImportHistoryEntry[]> {
  return (await kvs.get<ImportHistoryEntry[]>(productKeys(product).importHistory)) ?? [];
}

export async function appendImportHistory(product: Product, entry: ImportHistoryEntry): Promise<void> {
  const history = await getImportHistory(product);
  await kvs.set(productKeys(product).importHistory, [entry, ...history].slice(0, HISTORY_LIMIT));
}

export async function clearImportHistory(product: Product): Promise<void> {
  await kvs.delete(productKeys(product).importHistory);
}

export async function getAccessSettings(): Promise<AccessSettings> {
  const stored = await kvs.get<Partial<AccessSettings>>(STORAGE_KEYS.access);
  return { ...DEFAULT_ACCESS, ...(stored ?? {}) };
}

export async function saveAccessSettings(access: AccessSettings): Promise<void> {
  await kvs.set(STORAGE_KEYS.access, access);
}
