// Shared domain types used by the Forge backend, the Custom UI frontend and the tests.

export const CATEGORIES = [
  'Productivity',
  'Utilities & Admin',
  'Diagramming & Design',
  'Project Management',
  'Security & Compliance',
  'Other',
] as const;
export type AppCategory = (typeof CATEGORIES)[number];

export const PLATFORMS = ['Forge', 'Connect', 'Unknown'] as const;
export type AppPlatform = (typeof PLATFORMS)[number];

export const APP_STATUSES = ['Active', 'Action Required', 'Migration Required', 'Free', 'Inactive'] as const;
export type AppStatus = (typeof APP_STATUSES)[number];

export const BILLING_CYCLES = ['monthly', 'annual', 'free'] as const;
export type BillingCycle = (typeof BILLING_CYCLES)[number];

export const UPDATE_STATUSES = [
  'Up to Date',
  'Update Available',
  'Scope Update Pending',
  'Connect -> Forge Migration',
] as const;
export type UpdateStatus = (typeof UPDATE_STATUSES)[number];

/** Renewal alert thresholds evaluated by the daily scheduled trigger. */
export type AlertThreshold = 90 | 60 | 30 | 0 | null;

export interface AppSubscriptionRecord {
  appKey: string;
  name: string;
  vendor: string;
  category: AppCategory;
  platform: AppPlatform;
  status: AppStatus;
  licenseTier: string;
  /** Installed app version as reported by the CSV (e.g. "8.42.0"); empty when unknown. Older records may lack it. */
  appVersion?: string;
  billableSeats: number | null;
  billingCycle: BillingCycle;
  expirationDate: string | null;
  updateStatus: UpdateStatus;
  currentAnnualCost: number;
  projectedTierJumpCost: number;
  costCenter: string;
  owner: string;
  notes: string;
  visible: boolean;
  visibilityLocked: boolean;
  firstSeenImportId: string;
  lastUpdatedImportId: string;
  updatedAt: string;
  /** True when the app was first created by the most recent CSV import. */
  isNewInLastImport?: boolean;
  /** Maintained by the daily renewal check: days until Sydney rollover of expirationDate. */
  daysUntilExpiry?: number | null;
  /** Maintained by the daily renewal check: tightest threshold crossed (90/60/30), 0 = expired. */
  alertThreshold?: AlertThreshold;
}

export type Currency = 'USD' | 'EUR';
export type KpiScope = 'visible_only' | 'all_paid';

import type { InventoryColumnKey } from './columns';
import { DEFAULT_INVENTORY_COLUMNS } from './columns';

export interface ForecastSettings {
  currency: Currency;
  currentBillableUsers: number;
  monthlySeatGrowthPct: number;
  tierStepThresholdUsers: number;
  kpiScope: KpiScope;
  lastSyncAt: string | null;
  /** Visible inventory table columns, in display order. */
  inventoryColumns: InventoryColumnKey[];
}

export const DEFAULT_SETTINGS: ForecastSettings = {
  currency: 'USD',
  currentBillableUsers: 450,
  monthlySeatGrowthPct: 1.5,
  tierStepThresholdUsers: 500,
  kpiScope: 'visible_only',
  lastSyncAt: null,
  inventoryColumns: [...DEFAULT_INVENTORY_COLUMNS],
};

export interface ImportHistoryEntry {
  importId: string;
  uploadedBy: string;
  uploadedAt: string;
  totalRows: number;
  addedCount: number;
  updatedCount: number;
  hiddenPreservedCount: number;
  errorCount?: number;
  source?: 'csv' | 'sample';
}

export interface RowIssue {
  row: number; // 1-based data row number (header excluded)
  level: 'warning' | 'error';
  message: string;
}

export interface ImportResult {
  entry: ImportHistoryEntry;
  issues: RowIssue[];
  newAppKeys: string[];
}

/** Editable fields an admin can change in the Editing View. */
export interface AppEdit {
  appKey: string;
  visible?: boolean;
  costCenter?: string;
  owner?: string;
  category?: AppCategory;
  updateStatus?: UpdateStatus;
  notes?: string;
  appVersion?: string;
}

export interface DashboardPayload {
  product: Product;
  apps: AppSubscriptionRecord[];
  settings: ForecastSettings;
  isAdmin: boolean;
  totalImported: number;
  hiddenCount: number;
  lastImport: ImportHistoryEntry | null;
}

/** A user granted view access in addition to Confluence administrators. */
export interface AccessUser {
  accountId: string;
  displayName: string;
}

/** A Confluence group whose members are granted view access. */
export interface AccessGroup {
  groupId: string;
  name: string;
}

/**
 * Who can see App Command Center data. Confluence administrators always can;
 * the users and groups listed here are granted read access in addition.
 */
export interface AccessSettings {
  users: AccessUser[];
  groups: AccessGroup[];
  updatedAt: string | null;
  updatedBy: string | null;
}

export const DEFAULT_ACCESS: AccessSettings = { users: [], groups: [], updatedAt: null, updatedBy: null };

/** The two command centers. Each keeps its own apps, settings and import history. */
export type Product = 'confluence' | 'jira';
export const PRODUCTS: readonly Product[] = ['confluence', 'jira'];
export const PRODUCT_LABELS: Record<Product, string> = { confluence: 'Confluence', jira: 'Jira' };

export function isProduct(v: unknown): v is Product {
  return v === 'confluence' || v === 'jira';
}

export const STORAGE_KEYS = {
  appPrefix: 'app:',
  settings: 'settings:forecast',
  access: 'settings:access',
  importHistory: 'import:history',
} as const;

/**
 * Storage keys per command center. Confluence keeps the original unprefixed keys so
 * data stored before the Jira section existed stays where it is. "jira:app:" never
 * matches a beginsWith("app:") query, so the two inventories cannot mix.
 */
export function productKeys(product: Product) {
  const p = product === 'confluence' ? '' : `${product}:`;
  return {
    appPrefix: `${p}${STORAGE_KEYS.appPrefix}`,
    settings: `${p}${STORAGE_KEYS.settings}`,
    importHistory: `${p}${STORAGE_KEYS.importHistory}`,
  };
}
