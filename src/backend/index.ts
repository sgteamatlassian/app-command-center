// Forge entrypoints: Custom UI resolver and the daily renewal scheduled trigger.

import Resolver from '@forge/resolver';
import {
  CATEGORIES,
  type AccessGroup,
  type AccessSettings,
  type AccessUser,
  DEFAULT_SETTINGS,
  UPDATE_STATUSES,
  type AppEdit,
  type AppSubscriptionRecord,
  type DashboardPayload,
  type ForecastSettings,
  type ImportHistoryEntry,
  type ImportResult,
  type Product,
  PRODUCTS,
  isProduct,
} from '../shared/types';
import { alertThresholdFor, daysUntilExpiry, forecastedRenewalCost, isPaid } from '../shared/forecast';
import { EXPORT_HEADERS, sampleCsvTemplate, parseImportCsv, toCsv, upsertRecords } from './csvImport';
import { ForbiddenError, NO_VIEW_ACCESS_MESSAGE, isNeedsAuthentication, requireAdmin, resolveCaller, searchGroups, searchUsers } from './auth';
import { sanitizeAccessSettings } from './access';
import * as store from './storage';
import { sanitizeColumns } from '../shared/columns';
import { buildSampleData } from './sampleData';

type Ok<T> = { ok: true; data: T };
type Fail = { ok: false; error: string; forbidden?: boolean };
export type ResolverResponse<T> = Ok<T> | Fail;

const MAX_CSV_BYTES = 2_000_000;
const MAX_TEXT = 2000;

async function guard<T>(fn: () => Promise<T>): Promise<ResolverResponse<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    // Let Forge's "user must grant consent" error reach the bridge so Confluence shows the Allow access prompt.
    if (isNeedsAuthentication(e)) throw e;
    if (e instanceof ForbiddenError) return { ok: false, error: e.message, forbidden: true };
    console.error(e);
    return { ok: false, error: e instanceof Error ? e.message : 'Unexpected error' };
  }
}

const newImportId = (prefix: string) => `${prefix}-${new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}-${Math.random().toString(36).slice(2, 7)}`;

function cleanText(v: unknown): string {
  return typeof v === 'string' ? v.trim().slice(0, MAX_TEXT) : '';
}

function withAlerts(app: AppSubscriptionRecord, now: Date): AppSubscriptionRecord {
  const days = daysUntilExpiry(app.expirationDate, now);
  return { ...app, daysUntilExpiry: days, alertThreshold: app.billingCycle === 'free' ? null : alertThresholdFor(days) };
}

/** Throws unless the caller is an admin or has been granted view access. Returns the caller. */
async function requireViewer(accountId: string | undefined) {
  const caller = await resolveCaller(accountId, await store.getAccessSettings());
  if (!caller.canView) throw new ForbiddenError(NO_VIEW_ACCESS_MESSAGE);
  return caller;
}

/** Which command center a call is for. Older clients send nothing and mean Confluence. */
function productOf(payload: unknown): Product {
  const p = (payload as { product?: unknown } | undefined)?.product;
  if (p === undefined) return 'confluence';
  if (!isProduct(p)) throw new Error('Unknown command center.');
  return p;
}

const resolver = new Resolver();

resolver.define('getDashboard', async ({ payload, context }) =>
  guard<DashboardPayload>(async () => {
    const product = productOf(payload);
    const { isAdmin } = await requireViewer(context.accountId);
    const [apps, settings, history] = await Promise.all([store.listApps(product), store.getSettings(product), store.getImportHistory(product)]);
    const now = new Date();
    return {
      product,
      apps: apps.map((a) => withAlerts(a, now)).sort((a, b) => a.name.localeCompare(b.name)),
      settings,
      isAdmin,
      totalImported: apps.length,
      hiddenCount: apps.filter((a) => !a.visible).length,
      lastImport: history[0] ?? null,
    };
  }),
);

resolver.define('getImportHistory', async ({ payload, context }) =>
  guard<ImportHistoryEntry[]>(async () => {
    const product = productOf(payload);
    await requireAdmin(context.accountId);
    return store.getImportHistory(product);
  }),
);

resolver.define('getSampleTemplate', async ({ payload, context }) =>
  guard<string>(async () => {
    const product = productOf(payload);
    await requireAdmin(context.accountId);
    return sampleCsvTemplate(product);
  }),
);

resolver.define('getAccessSettings', async ({ context }) =>
  guard<AccessSettings>(async () => {
    await requireAdmin(context.accountId);
    return store.getAccessSettings();
  }),
);

resolver.define('updateAccessSettings', async ({ payload, context }) =>
  guard<AccessSettings>(async () => {
    await requireAdmin(context.accountId);
    const next = sanitizeAccessSettings(payload?.access, context.accountId ?? 'unknown', new Date().toISOString());
    await store.saveAccessSettings(next);
    return next;
  }),
);

resolver.define('searchUsers', async ({ payload, context }) =>
  guard<AccessUser[]>(async () => {
    await requireAdmin(context.accountId);
    return searchUsers(payload?.query);
  }),
);

resolver.define('searchGroups', async ({ payload, context }) =>
  guard<AccessGroup[]>(async () => {
    await requireAdmin(context.accountId);
    return searchGroups(payload?.query);
  }),
);

resolver.define('importCsv', async ({ payload, context }) =>
  guard<ImportResult>(async () => {
    const product = productOf(payload);
    await requireAdmin(context.accountId);
    const csv = typeof payload?.csv === 'string' ? payload.csv : '';
    if (!csv.trim()) throw new Error('The uploaded file is empty.');
    if (csv.length > MAX_CSV_BYTES) throw new Error('The CSV file is too large (limit 2 MB).');

    const parsed = parseImportCsv(csv);
    const importId = newImportId('csv');
    const nowIso = new Date().toISOString();
    const fatal = parsed.issues.some((i) => i.row === 0 && i.level === 'error');

    const entry: ImportHistoryEntry = {
      importId,
      uploadedBy: context.accountId ?? 'unknown',
      uploadedAt: nowIso,
      totalRows: parsed.totalRows,
      addedCount: 0,
      updatedCount: 0,
      hiddenPreservedCount: 0,
      errorCount: parsed.issues.filter((i) => i.level === 'error').length,
      source: 'csv',
    };
    if (fatal || parsed.rows.length === 0) {
      return { entry, issues: parsed.issues, newAppKeys: [] };
    }

    const existing = new Map((await store.listApps(product)).map((a) => [a.appKey, a]));
    const outcome = upsertRecords(existing, parsed.rows, importId, nowIso);
    await store.saveApps(product, outcome.toWrite.map((a) => withAlerts(a, new Date())));

    entry.addedCount = outcome.addedCount;
    entry.updatedCount = outcome.updatedCount;
    entry.hiddenPreservedCount = outcome.hiddenPreservedCount;
    await store.appendImportHistory(product, entry);
    const settings = await store.getSettings(product);
    await store.saveSettings(product, { ...settings, lastSyncAt: nowIso });

    const issues = parsed.unknownHeaders.length
      ? [{ row: 0, level: 'warning' as const, message: `Ignored unrecognised column(s): ${parsed.unknownHeaders.join(', ')}.` }, ...parsed.issues]
      : parsed.issues;
    return { entry, issues, newAppKeys: outcome.newAppKeys };
  }),
);

resolver.define('saveAppEdits', async ({ payload, context }) =>
  guard<{ saved: number }>(async () => {
    const product = productOf(payload);
    await requireAdmin(context.accountId);
    const edits: AppEdit[] = Array.isArray(payload?.edits) ? payload.edits : [];
    const existing = new Map((await store.listApps(product)).map((a) => [a.appKey, a]));
    const nowIso = new Date().toISOString();
    const changed: AppSubscriptionRecord[] = [];

    for (const edit of edits) {
      const prev = existing.get(String(edit?.appKey ?? ''));
      if (!prev) continue;
      const next: AppSubscriptionRecord = { ...prev, updatedAt: nowIso };
      if (typeof edit.visible === 'boolean' && edit.visible !== prev.visible) {
        next.visible = edit.visible;
        next.visibilityLocked = true;
      } else if (typeof edit.visible === 'boolean') {
        next.visibilityLocked = true;
      }
      if (edit.costCenter !== undefined) next.costCenter = cleanText(edit.costCenter);
      if (edit.owner !== undefined) next.owner = cleanText(edit.owner);
      if (edit.notes !== undefined) next.notes = cleanText(edit.notes);
      if (edit.appVersion !== undefined) next.appVersion = cleanText(edit.appVersion).slice(0, 64);
      if (edit.category !== undefined) {
        if (!CATEGORIES.includes(edit.category)) throw new Error(`Invalid category for ${prev.name}.`);
        next.category = edit.category;
      }
      if (edit.updateStatus !== undefined) {
        if (!UPDATE_STATUSES.includes(edit.updateStatus)) throw new Error(`Invalid update status for ${prev.name}.`);
        next.updateStatus = edit.updateStatus;
        if (next.status !== 'Free' && next.status !== 'Inactive') {
          next.status =
            edit.updateStatus === 'Connect -> Forge Migration'
              ? 'Migration Required'
              : edit.updateStatus === 'Scope Update Pending'
                ? 'Action Required'
                : (next.daysUntilExpiry ?? 1) <= 0
                  ? 'Action Required'
                  : 'Active';
        }
      }
      changed.push(next);
    }
    await store.saveApps(product, changed);
    return { saved: changed.length };
  }),
);

resolver.define('bulkUpdateVisibility', async ({ payload, context }) =>
  guard<{ updated: number }>(async () => {
    const product = productOf(payload);
    await requireAdmin(context.accountId);
    const mode = payload?.mode as 'showAllPaid' | 'hideFree' | 'show' | 'hide';
    const keys = new Set<string>(Array.isArray(payload?.appKeys) ? payload.appKeys.map(String) : []);
    const apps = await store.listApps(product);
    const target = (a: AppSubscriptionRecord): boolean | undefined => {
      switch (mode) {
        case 'showAllPaid':
          return isPaid(a) ? true : undefined;
        case 'hideFree':
          return !isPaid(a) ? false : undefined;
        case 'show':
          return keys.has(a.appKey) ? true : undefined;
        case 'hide':
          return keys.has(a.appKey) ? false : undefined;
        default:
          throw new Error('Unknown bulk visibility mode.');
      }
    };
    const nowIso = new Date().toISOString();
    const changed = apps.flatMap((a) => {
      const v = target(a);
      return v === undefined || v === a.visible ? [] : [{ ...a, visible: v, visibilityLocked: true, updatedAt: nowIso }];
    });
    await store.saveApps(product, changed);
    return { updated: changed.length };
  }),
);

resolver.define('updateForecastSettings', async ({ payload, context }) =>
  guard<ForecastSettings>(async () => {
    const product = productOf(payload);
    await requireAdmin(context.accountId);
    const input = (payload?.settings ?? {}) as Partial<ForecastSettings>;
    const current = await store.getSettings(product);
    const num = (v: unknown, min: number, max: number, fallback: number) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
    };
    const next: ForecastSettings = {
      currency: input.currency === 'EUR' || input.currency === 'USD' ? input.currency : current.currency,
      currentBillableUsers: Math.round(num(input.currentBillableUsers, 0, 10_000_000, current.currentBillableUsers)),
      monthlySeatGrowthPct: num(input.monthlySeatGrowthPct, -100, 100, current.monthlySeatGrowthPct),
      tierStepThresholdUsers: Math.round(num(input.tierStepThresholdUsers, 1, 10_000_000, current.tierStepThresholdUsers)),
      kpiScope: input.kpiScope === 'all_paid' || input.kpiScope === 'visible_only' ? input.kpiScope : current.kpiScope,
      lastSyncAt: current.lastSyncAt,
      inventoryColumns: input.inventoryColumns === undefined ? current.inventoryColumns : sanitizeColumns(input.inventoryColumns),
    };
    await store.saveSettings(product, next);
    return next;
  }),
);

resolver.define('loadSampleData', async ({ payload, context }) =>
  guard<{ loaded: number }>(async () => {
    const product = productOf(payload);
    await requireAdmin(context.accountId);
    if ((await store.listApps(product)).length > 0) {
      throw new Error('Sample data can only be loaded while no apps are stored. Reset data first.');
    }
    const now = new Date();
    const importId = newImportId('sample');
    const records = buildSampleData(product, now, importId).map((a) => withAlerts(a, now));
    await store.saveApps(product, records);
    const settings = await store.getSettings(product);
    await store.saveSettings(product, { ...settings, lastSyncAt: now.toISOString() });
    await store.appendImportHistory(product, {
      importId,
      uploadedBy: context.accountId ?? 'unknown',
      uploadedAt: now.toISOString(),
      totalRows: records.length,
      addedCount: records.length,
      updatedCount: 0,
      hiddenPreservedCount: 0,
      source: 'sample',
    });
    return { loaded: records.length };
  }),
);

resolver.define('resetData', async ({ payload, context }) =>
  guard<{ deleted: number }>(async () => {
    const product = productOf(payload);
    await requireAdmin(context.accountId);
    const deleted = await store.deleteAllApps(product);
    await store.clearImportHistory(product);
    // The column layout is a display preference, so it survives a data reset.
    const { inventoryColumns } = await store.getSettings(product);
    await store.saveSettings(product, { ...DEFAULT_SETTINGS, inventoryColumns });
    return { deleted };
  }),
);

resolver.define('exportCsv', async ({ payload, context }) =>
  guard<string>(async () => {
    const product = productOf(payload);
    await requireViewer(context.accountId);
    const costCenter = typeof payload?.costCenter === 'string' ? payload.costCenter : '';
    const [apps, settings] = await Promise.all([store.listApps(product), store.getSettings(product)]);
    const now = new Date();
    const rows = apps
      .filter((a) => a.visible && (!costCenter || a.costCenter === costCenter))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((a) => [
        a.appKey, a.name, a.vendor, a.appVersion ?? '', a.category, a.platform, a.status, a.licenseTier, a.billableSeats ?? '',
        a.billingCycle, a.expirationDate ?? '', daysUntilExpiry(a.expirationDate, now) ?? '', a.updateStatus,
        a.currentAnnualCost, forecastedRenewalCost(a, settings, now), a.costCenter, a.owner, a.notes,
      ]);
    return toCsv(EXPORT_HEADERS, rows);
  }),
);

export const handler = resolver.getDefinitions();

/** Daily scheduled trigger: refresh days-until-expiry and 90/60/30-day alert flags. */
export async function dailyRenewalCheck(): Promise<void> {
  const now = new Date();
  for (const product of PRODUCTS) {
    const apps = await store.listApps(product);
    const changed = apps.flatMap((a) => {
      const next = withAlerts(a, now);
      return next.daysUntilExpiry !== a.daysUntilExpiry || next.alertThreshold !== a.alertThreshold ? [next] : [];
    });
    await store.saveApps(product, changed);
    const crossed = changed.filter((a) => a.alertThreshold !== null && a.alertThreshold !== undefined);
    console.log(`daily-renewal-check [${product}]: ${apps.length} apps scanned, ${changed.length} updated, ${crossed.length} within alert thresholds.`);
  }
}
