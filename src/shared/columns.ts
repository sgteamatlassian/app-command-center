/** Columns of the App Subscription & Status Inventory table. */
export const INVENTORY_COLUMNS = [
  { key: 'name', label: 'App Name & Vendor', required: true, defaultOn: true },
  { key: 'appVersion', label: 'Version', defaultOn: true },
  { key: 'status', label: 'Status', defaultOn: true },
  { key: 'licenseTier', label: 'License Tier', defaultOn: true },
  { key: 'expirationDate', label: 'Expiration Date', defaultOn: true },
  { key: 'updateStatus', label: 'Update Status', defaultOn: true },
  { key: 'currentAnnualCost', label: 'Current Annual Cost', num: true, defaultOn: true },
  { key: 'forecast', label: 'Forecasted Renewal', num: true, defaultOn: true },
  { key: 'costCenter', label: 'Cost Center / Owner', defaultOn: true },
  { key: 'category', label: 'Category', defaultOn: false },
  { key: 'platform', label: 'Platform', defaultOn: false },
  { key: 'billingCycle', label: 'Billing Cycle', defaultOn: false },
  { key: 'billableSeats', label: 'Billable Seats', num: true, defaultOn: false },
  { key: 'notes', label: 'Notes', defaultOn: false },
] as const satisfies readonly { key: string; label: string; required?: boolean; num?: boolean; defaultOn: boolean }[];

export type InventoryColumnKey = (typeof INVENTORY_COLUMNS)[number]['key'];

export const DEFAULT_INVENTORY_COLUMNS: InventoryColumnKey[] = INVENTORY_COLUMNS.filter((c) => c.defaultOn).map((c) => c.key);

const KNOWN = new Set<string>(INVENTORY_COLUMNS.map((c) => c.key));

/**
 * Keeps known keys in the given order, drops duplicates and always keeps
 * "name" as the first column. Anything unusable falls back to the defaults.
 */
export function sanitizeColumns(input: unknown): InventoryColumnKey[] {
  if (!Array.isArray(input)) return [...DEFAULT_INVENTORY_COLUMNS];
  const out: InventoryColumnKey[] = ['name'];
  for (const k of input) {
    if (typeof k === 'string' && KNOWN.has(k) && !out.includes(k as InventoryColumnKey)) out.push(k as InventoryColumnKey);
  }
  return out.length > 1 ? out : [...DEFAULT_INVENTORY_COLUMNS];
}
