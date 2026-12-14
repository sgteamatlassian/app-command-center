// Pure forecasting, KPI and Australia/Sydney rollover helpers.
// No Forge imports here: this module is shared by the backend, the frontend and the tests.

import type {
  AlertThreshold,
  AppCategory,
  AppSubscriptionRecord,
  ForecastSettings,
  KpiScope,
} from './types';

export const SYDNEY_TZ = 'Australia/Sydney';
export const DAY_MS = 86_400_000;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

/** Returns true for a real calendar date written as YYYY-MM-DD. */
export function isValidIsoDate(value: string): boolean {
  const m = ISO_DATE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

const offsetFormatterCache = new Map<string, Intl.DateTimeFormat>();
function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let f = offsetFormatterCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    offsetFormatterCache.set(timeZone, f);
  }
  return f;
}

/** Offset (ms) of `timeZone` from UTC at the given instant. Positive east of Greenwich. */
export function timeZoneOffsetMs(instantMs: number, timeZone: string): number {
  const parts: Record<string, number> = {};
  for (const p of formatterFor(timeZone).formatToParts(new Date(instantMs))) {
    if (p.type !== 'literal') parts[p.type] = Number(p.value);
  }
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  const truncated = instantMs - (((instantMs % 1000) + 1000) % 1000);
  return asUtc - truncated;
}

/**
 * The instant at which a licence listed as expiring on `isoDate` rolls over:
 * 00:00:00 Australia/Sydney on that calendar date (DST aware).
 */
export function sydneyRolloverInstant(isoDate: string, timeZone: string = SYDNEY_TZ): Date | null {
  if (!isValidIsoDate(isoDate)) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  const wallClockAsUtc = Date.UTC(y, m - 1, d, 0, 0, 0);
  // Two passes resolve the offset correctly even when the guess straddles a DST change.
  let guess = wallClockAsUtc - timeZoneOffsetMs(wallClockAsUtc, timeZone);
  guess = wallClockAsUtc - timeZoneOffsetMs(guess, timeZone);
  return new Date(guess);
}

/**
 * Whole days remaining until the Sydney rollover of `isoDate` (rounded up).
 * 1 means "rolls over within the next 24h"; 0 or less means expired.
 */
export function daysUntilExpiry(isoDate: string | null, now: Date = new Date()): number | null {
  if (!isoDate) return null;
  const rollover = sydneyRolloverInstant(isoDate);
  if (!rollover) return null;
  return Math.ceil((rollover.getTime() - now.getTime()) / DAY_MS) + 0; // + 0 normalises -0
}

/** Tightest renewal alert threshold crossed: 0 (expired), 30, 60, 90, or null. */
export function alertThresholdFor(days: number | null): AlertThreshold {
  if (days === null) return null;
  if (days <= 0) return 0;
  if (days <= 30) return 30;
  if (days <= 60) return 60;
  if (days <= 90) return 90;
  return null;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Calendar year/month (0-based) of `now` as seen in Sydney. */
export function sydneyYearMonth(now: Date): { year: number; month: number } {
  const local = new Date(now.getTime() + timeZoneOffsetMs(now.getTime(), SYDNEY_TZ));
  return { year: local.getUTCFullYear(), month: local.getUTCMonth() };
}

export function formatDisplayDate(isoDate: string | null): string {
  if (!isoDate || !isValidIsoDate(isoDate)) return '—';
  const [y, m, d] = isoDate.split('-').map(Number);
  return `${MONTH_NAMES[m - 1]} ${d}, ${y}`;
}

/** e.g. "Dec 14, 2026 07:14 UTC" */
export function formatUtcTimestamp(iso: string | null): string {
  if (!iso) return 'never';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'never';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${MONTH_NAMES[dt.getUTCMonth()]} ${dt.getUTCDate()}, ${dt.getUTCFullYear()} ${pad(dt.getUTCHours())}:${pad(dt.getUTCMinutes())} UTC`;
}

// ---------------------------------------------------------------------------
// Cost helpers
// ---------------------------------------------------------------------------

/** Cloud monthly price converted to an annualised figure for budgeting (monthly × 12). */
export function monthlyToAnnual(monthly: number): number {
  return round2(monthly * 12);
}

/** Marketplace annual-licence list price equivalent for a monthly rate (annual = 10 × monthly). */
export function marketplaceAnnualEquivalent(monthly: number): number {
  return round2(monthly * 10);
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function isPaid(app: AppSubscriptionRecord): boolean {
  return app.billingCycle !== 'free' && app.currentAnnualCost > 0;
}

/** The set of apps that KPI cards and charts are computed over. */
export function appsInScope(apps: AppSubscriptionRecord[], scope: KpiScope): AppSubscriptionRecord[] {
  return scope === 'all_paid' ? apps.filter(isPaid) : apps.filter((a) => a.visible);
}

export function projectedUsers(current: number, monthlyGrowthPct: number, months: number): number {
  return current * Math.pow(1 + monthlyGrowthPct / 100, months);
}

/**
 * First month index (1-based, months from now) in which projected users reach the tier threshold.
 * Null when already at/above the threshold or when it is not reached within `horizon` months.
 */
export function tierCrossingMonth(settings: ForecastSettings, horizon: number): number | null {
  const { currentBillableUsers: cur, monthlySeatGrowthPct: g, tierStepThresholdUsers: t } = settings;
  if (cur >= t || g <= 0) return null;
  for (let m = 1; m <= horizon; m++) {
    if (projectedUsers(cur, g, m) >= t) return m;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Forecast
// ---------------------------------------------------------------------------

export interface ForecastMonth {
  index: number; // 0 = current month
  monthKey: string; // YYYY-MM
  label: string; // "Jan 27"
  baseRenewalCost: number;
  tierJumpCost: number;
  cumulativeSpend: number;
  projectedUsers: number;
  renewals: string[]; // appKeys renewing (annual) this month
}

export interface ForecastResult {
  months: ForecastMonth[];
  totalBase: number;
  totalTierJump: number;
  total: number;
  tierCrossingMonth: number | null;
}

/** Month index (0..horizon-1) for each yearly anniversary of `isoDate` that falls inside the horizon. */
export function renewalMonthIndexes(isoDate: string, start: { year: number; month: number }, horizon: number): number[] {
  const [y, m] = isoDate.split('-').map(Number);
  let idx = (y - start.year) * 12 + (m - 1 - start.month);
  // An already-lapsed annual licence is assumed to renew on its next anniversary.
  while (idx < 0) idx += 12;
  const out: number[] = [];
  for (; idx < horizon; idx += 12) out.push(idx);
  return out;
}

export function buildForecast(
  apps: AppSubscriptionRecord[],
  settings: ForecastSettings,
  horizon = 12,
  now: Date = new Date(),
): ForecastResult {
  const start = sydneyYearMonth(now);
  const crossing = tierCrossingMonth(settings, horizon);
  const months: ForecastMonth[] = Array.from({ length: horizon }, (_, i) => {
    const y = start.year + Math.floor((start.month + i) / 12);
    const mo = (start.month + i) % 12;
    return {
      index: i,
      monthKey: `${y}-${String(mo + 1).padStart(2, '0')}`,
      label: `${MONTH_NAMES[mo]} ${String(y).slice(2)}`,
      baseRenewalCost: 0,
      tierJumpCost: 0,
      cumulativeSpend: 0,
      projectedUsers: Math.round(projectedUsers(settings.currentBillableUsers, settings.monthlySeatGrowthPct, i)),
      renewals: [],
    };
  });

  const scoped = appsInScope(apps, settings.kpiScope).filter((a) => isPaid(a) && a.status !== 'Inactive');
  for (const app of scoped) {
    const seatBased = app.billableSeats !== null && app.projectedTierJumpCost > 0;
    const jumpApplies = (idx: number) => seatBased && crossing !== null && idx >= crossing;

    if (app.billingCycle === 'monthly') {
      for (const month of months) {
        month.baseRenewalCost += app.currentAnnualCost / 12;
        if (jumpApplies(month.index)) month.tierJumpCost += app.projectedTierJumpCost / 12;
      }
      continue;
    }

    // Annual: the full renewal lands in the renewal month. Unknown dates are budgeted in month 0.
    const idxs =
      app.expirationDate && isValidIsoDate(app.expirationDate)
        ? renewalMonthIndexes(app.expirationDate, start, horizon)
        : [0];
    for (const idx of idxs) {
      months[idx].baseRenewalCost += app.currentAnnualCost;
      months[idx].renewals.push(app.appKey);
      if (jumpApplies(idx)) months[idx].tierJumpCost += app.projectedTierJumpCost;
    }
  }

  let running = 0;
  for (const month of months) {
    month.baseRenewalCost = round2(month.baseRenewalCost);
    month.tierJumpCost = round2(month.tierJumpCost);
    running += month.baseRenewalCost + month.tierJumpCost;
    month.cumulativeSpend = round2(running);
  }
  const totalBase = round2(months.reduce((s, m) => s + m.baseRenewalCost, 0));
  const totalTierJump = round2(months.reduce((s, m) => s + m.tierJumpCost, 0));
  return { months, totalBase, totalTierJump, total: round2(totalBase + totalTierJump), tierCrossingMonth: crossing };
}

// ---------------------------------------------------------------------------
// KPIs & breakdowns
// ---------------------------------------------------------------------------

export type Health = 'Optimal' | 'Warning' | 'Critical';

export function healthOf(app: AppSubscriptionRecord, now: Date = new Date()): Health {
  const days = daysUntilExpiry(app.expirationDate, now);
  if (
    (days !== null && days <= 30 && app.billingCycle !== 'free') ||
    app.updateStatus === 'Connect -> Forge Migration' ||
    app.status === 'Migration Required'
  ) {
    return 'Critical';
  }
  if (
    (days !== null && days <= 60 && app.billingCycle !== 'free') ||
    app.updateStatus === 'Scope Update Pending' ||
    app.updateStatus === 'Update Available' ||
    app.status === 'Action Required'
  ) {
    return 'Warning';
  }
  return 'Optimal';
}

export interface Kpis {
  totalApps: number;
  paidCount: number;
  freeCount: number;
  pendingReviewCount: number;
  annualForecast: number;
  currentAnnualSpend: number;
  yoyDeltaPct: number | null;
  costPerUserMonth: number | null;
  renewals60Count: number;
  renewals60Value: number;
  nextRenewal: { name: string; date: string; days: number } | null;
  scopeApprovals: number;
  connectMigrations: number;
  complianceActions: number;
  excludesHidden: boolean;
}

export function computeKpis(apps: AppSubscriptionRecord[], settings: ForecastSettings, now: Date = new Date()): Kpis {
  const scoped = appsInScope(apps, settings.kpiScope);
  const forecast = buildForecast(apps, settings, 12, now);
  const paid = scoped.filter(isPaid);
  const currentAnnualSpend = round2(paid.filter((a) => a.status !== 'Inactive').reduce((s, a) => s + a.currentAnnualCost, 0));

  const upcoming = paid
    .map((a) => ({ app: a, days: daysUntilExpiry(a.expirationDate, now) }))
    .filter((x): x is { app: AppSubscriptionRecord; days: number } => x.days !== null && x.days > 0 && x.days <= 60)
    .sort((a, b) => a.days - b.days);

  const scopeApprovals = scoped.filter((a) => a.updateStatus === 'Scope Update Pending').length;
  const connectMigrations = scoped.filter(
    (a) => a.updateStatus === 'Connect -> Forge Migration' || a.status === 'Migration Required',
  ).length;

  return {
    totalApps: scoped.length,
    paidCount: paid.length,
    freeCount: scoped.length - paid.length,
    pendingReviewCount: scoped.filter((a) => a.status === 'Action Required' || a.status === 'Migration Required').length,
    annualForecast: forecast.total,
    currentAnnualSpend,
    yoyDeltaPct: currentAnnualSpend > 0 ? round2(((forecast.total - currentAnnualSpend) / currentAnnualSpend) * 100) : null,
    costPerUserMonth: settings.currentBillableUsers > 0 ? round2(forecast.total / 12 / settings.currentBillableUsers) : null,
    renewals60Count: upcoming.length,
    renewals60Value: round2(upcoming.reduce((s, x) => s + x.app.currentAnnualCost, 0)),
    nextRenewal: upcoming[0]
      ? { name: upcoming[0].app.name, date: upcoming[0].app.expirationDate as string, days: upcoming[0].days }
      : null,
    scopeApprovals,
    connectMigrations,
    complianceActions: scopeApprovals + connectMigrations,
    excludesHidden: settings.kpiScope === 'visible_only' && apps.some((a) => !a.visible),
  };
}

export interface CategorySlice {
  category: AppCategory;
  cost: number;
  count: number;
}

export function categoryBreakdown(apps: AppSubscriptionRecord[], scope: KpiScope): CategorySlice[] {
  const map = new Map<AppCategory, CategorySlice>();
  for (const a of appsInScope(apps, scope)) {
    const slice = map.get(a.category) ?? { category: a.category, cost: 0, count: 0 };
    slice.cost = round2(slice.cost + a.currentAnnualCost);
    slice.count += 1;
    map.set(a.category, slice);
  }
  return [...map.values()].sort((a, b) => b.cost - a.cost);
}

export function healthBreakdown(apps: AppSubscriptionRecord[], scope: KpiScope, now: Date = new Date()): Record<Health, number> {
  const out: Record<Health, number> = { Optimal: 0, Warning: 0, Critical: 0 };
  for (const a of appsInScope(apps, scope)) out[healthOf(a, now)] += 1;
  return out;
}

/** Cost for the renewal following the current term, including any projected tier jump. */
export function forecastedRenewalCost(app: AppSubscriptionRecord, settings: ForecastSettings, now: Date = new Date()): number {
  if (!isPaid(app)) return 0;
  const crossing = tierCrossingMonth(settings, 24);
  if (app.billableSeats === null || app.projectedTierJumpCost <= 0 || crossing === null) return app.currentAnnualCost;
  const days = daysUntilExpiry(app.expirationDate, now);
  const monthsToRenewal = days === null ? 0 : Math.max(0, Math.floor(days / 30.44));
  return round2(app.currentAnnualCost + (monthsToRenewal >= crossing ? app.projectedTierJumpCost : 0));
}
