// CSV parsing, validation, non-destructive upsert and safe CSV export.
// Everything in this module is pure (no Forge APIs) so it can be unit tested directly.

import {
  APP_STATUSES,
  CATEGORIES,
  type AppCategory,
  type AppPlatform,
  type AppStatus,
  type AppSubscriptionRecord,
  type BillingCycle,
  type RowIssue,
  type UpdateStatus,
} from '../shared/types';
import { isValidIsoDate, monthlyToAnnual, round2 } from '../shared/forecast';
import type { Product } from '../shared/types';

// ---------------------------------------------------------------------------
// Low-level CSV
// ---------------------------------------------------------------------------

/** RFC 4180 parser: quoted fields, escaped quotes, embedded commas/newlines, CRLF, BOM, ; or , delimiter. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, '');
  const firstLine = src.split(/\r?\n/, 1)[0] ?? '';
  const delimiter = countOutsideQuotes(firstLine, ';') > countOutsideQuotes(firstLine, ',') ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"' && field === '') inQuotes = true;
    else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  // Drop fully blank lines.
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

function countOutsideQuotes(line: string, ch: string): number {
  let n = 0;
  let q = false;
  for (const c of line) {
    if (c === '"') q = !q;
    else if (c === ch && !q) n++;
  }
  return n;
}

/** Neutralise spreadsheet formula injection: prefix cells starting with = + - @ (or tab/CR) with a quote. */
export function sanitizeCsvCell(value: unknown): string {
  let s = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return s;
}

function quoteCsvCell(s: string): string {
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(headers: string[], rows: unknown[][]): string {
  const lines = [headers, ...rows].map((r) => r.map((c) => quoteCsvCell(sanitizeCsvCell(c))).join(','));
  return lines.join('\r\n') + '\r\n';
}

// ---------------------------------------------------------------------------
// Header mapping
// ---------------------------------------------------------------------------

export type CanonicalField =
  | 'appKey'
  | 'name'
  | 'vendor'
  | 'licenseTier'
  | 'appVersion'
  | 'billableSeats'
  | 'billingCycle'
  | 'expirationDate'
  | 'annualCost'
  | 'monthlyCost'
  | 'cost'
  | 'status'
  | 'platform'
  | 'category'
  | 'updateStatus'
  | 'projectedTierJumpCost'
  | 'owner'
  | 'costCenter'
  | 'notes';

const ALIASES: Record<CanonicalField, string[]> = {
  appKey: ['appkey', 'key', 'addonkey', 'appid', 'pluginkey', 'applicationkey', 'marketplacekey'],
  name: ['name', 'appname', 'app', 'addonname', 'addon', 'application', 'applicationname', 'product', 'productname'],
  vendor: ['vendor', 'vendorname', 'partner', 'partnername', 'publisher', 'developer'],
  appVersion: ['appversion', 'version', 'currentversion', 'installedversion', 'pluginversion', 'addonversion', 'appver'],
  licenseTier: ['licensetier', 'licencetier', 'tier', 'edition', 'license', 'licence', 'plan', 'usertier', 'licensetype'],
  billableSeats: ['billableseats', 'seats', 'users', 'usercount', 'licensedusers', 'billableusers', 'seatcount'],
  billingCycle: ['billingcycle', 'billingperiod', 'cycle', 'billing', 'billingfrequency', 'term'],
  expirationDate: [
    'expirationdate', 'expirydate', 'expiry', 'expires', 'expiration', 'renewaldate', 'nextrenewal',
    'nextrenewaldate', 'enddate', 'licenseenddate', 'licenceenddate', 'nextbillingdate', 'maintenanceenddate',
  ],
  annualCost: ['annualcost', 'currentannualcost', 'yearlycost', 'annualprice', 'annualamount'],
  monthlyCost: ['monthlycost', 'monthlyprice', 'monthlyamount'],
  cost: ['cost', 'price', 'amount', 'licensecost', 'total', 'renewalcost'],
  status: ['status', 'licensestatus', 'appstatus'],
  platform: ['platform', 'framework', 'hosting', 'runtime'],
  category: ['category', 'appcategory'],
  updateStatus: ['updatestatus', 'update', 'governancestatus'],
  projectedTierJumpCost: ['projectedtierjumpcost', 'tierjumpcost', 'tierjump'],
  owner: ['owner', 'appowner', 'businessowner'],
  costCenter: ['costcenter', 'costcentre', 'cc'],
  notes: ['notes', 'note', 'comments', 'comment'],
};

export function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9]/g, '');
}

const HEADER_LOOKUP: Map<string, CanonicalField> = (() => {
  const m = new Map<string, CanonicalField>();
  for (const [field, aliases] of Object.entries(ALIASES) as [CanonicalField, string[]][]) {
    for (const a of aliases) m.set(a, field);
  }
  return m;
})();

/** Maps column index -> canonical field. Unknown columns are ignored; the first matching column wins. */
export function mapHeaders(headers: string[]): { mapping: Map<number, CanonicalField>; unknown: string[] } {
  const mapping = new Map<number, CanonicalField>();
  const used = new Set<CanonicalField>();
  const unknown: string[] = [];
  headers.forEach((h, i) => {
    const field = HEADER_LOOKUP.get(normalizeHeader(h));
    if (field && !used.has(field)) {
      mapping.set(i, field);
      used.add(field);
    } else if (!field && h.trim() !== '') unknown.push(h.trim());
  });
  return { mapping, unknown };
}

// ---------------------------------------------------------------------------
// Value normalisation
// ---------------------------------------------------------------------------

function slugPart(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Deterministic key for apps without an explicit key: `${vendor}::${name}` slugified. */
export function deriveAppKey(vendor: string, name: string): string {
  return `${slugPart(vendor) || 'unknown-vendor'}::${slugPart(name) || 'unknown-app'}`;
}

/** Normalises an explicit app key into a KVS-safe, case-insensitive identifier. */
export function normalizeAppKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._:-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 200);
}

export function parseNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  if (!/\d/.test(trimmed)) return null;
  let s = trimmed.replace(/[^\d.,-]/g, '');
  // "1.234,56" (European) -> "1234.56"; "1,234.56" -> "1234.56"
  if (/,\d{1,2}$/.test(s) && s.includes('.')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s) || /,\d{3}/.test(s)) s = s.replace(/,/g, '');
  else s = s.replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Accepts YYYY-MM-DD, YYYY/MM/DD, ISO timestamps, and DD/MM/YYYY or DD.MM.YYYY. */
export type DateOrder = 'mdy' | 'dmy';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const NUMERIC_DATE = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/;

/** Values that mean "no date" (e.g. free apps exported as "na"). */
export function isNoDateMarker(raw: string): boolean {
  return /^(na|n\/a|none|-|—|–|no date|never)$/i.test(raw.trim());
}

function toIso(y: number, m: number, d: number): string | null {
  const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return isValidIsoDate(iso) ? iso : null;
}

function monthIndex(name: string): number {
  const i = MONTHS.indexOf(name.slice(0, 3).toLowerCase());
  return i < 0 ? 0 : i + 1;
}

/**
 * Accepts ISO (2027-03-31), numeric dates with 2- or 4-digit years
 * (3/31/27, 31.03.2027) and month names (Mar 31, 2027 / 31 Mar 2027).
 * For numeric dates where both parts are <= 12 the file-level `order` decides.
 */
export function parseDate(raw: string, order: DateOrder = 'dmy'): string | null {
  const s = raw.trim();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/.exec(s);
  if (m) return toIso(+m[1], +m[2], +m[3]);
  m = NUMERIC_DATE.exec(s);
  if (m) {
    const a = +m[1];
    const b = +m[2];
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    if (a > 12) return toIso(y, b, a);
    if (b > 12) return toIso(y, a, b);
    return order === 'mdy' ? toIso(y, a, b) : toIso(y, b, a);
  }
  m = /^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})$/.exec(s);
  if (m && monthIndex(m[1])) return toIso(+m[3], monthIndex(m[1]), +m[2]);
  m = /^(\d{1,2})[\s-]+([A-Za-z]{3,9})\.?,?[\s-]+(\d{4})$/.exec(s);
  if (m && monthIndex(m[2])) return toIso(+m[3], monthIndex(m[2]), +m[1]);
  return null;
}

/**
 * Decides day/month order for a whole file from unambiguous values
 * (a first part > 12 means day-first, a second part > 12 means month-first).
 * Without evidence: dots are read day-first, slashes month-first.
 */
export function detectDateOrder(values: string[]): { order: DateOrder; guessed: boolean } {
  let dmy = 0;
  let mdy = 0;
  let dots = 0;
  let slashes = 0;
  for (const v of values) {
    const m = NUMERIC_DATE.exec(v.trim());
    if (!m) continue;
    if (v.includes('.')) dots++;
    else slashes++;
    if (+m[1] > 12) dmy++;
    else if (+m[2] > 12) mdy++;
  }
  if (mdy > dmy) return { order: 'mdy', guessed: false };
  if (dmy > mdy) return { order: 'dmy', guessed: false };
  return { order: slashes > dots ? 'mdy' : 'dmy', guessed: dots + slashes > 0 };
}

export function parseBillingCycle(raw: string): BillingCycle | null {
  const s = raw.trim().toLowerCase();
  if (/^(monthly|month|mo|per month|monthly subscription)$/.test(s)) return 'monthly';
  if (/^(annual|annually|yearly|year|yr|12 months|annual subscription)$/.test(s)) return 'annual';
  if (/^(free|none|n\/a|\$0|0)$/.test(s)) return 'free';
  return null;
}

export function parsePlatform(raw: string): AppPlatform {
  const s = raw.trim().toLowerCase();
  if (s.includes('forge')) return 'Forge';
  if (s.includes('connect')) return 'Connect';
  return 'Unknown';
}

export function parseCategory(raw: string): AppCategory | null {
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  const exact = CATEGORIES.find((c) => c.toLowerCase() === s);
  if (exact) return exact;
  if (/(admin|utilit)/.test(s)) return 'Utilities & Admin';
  if (/(secur|complian|audit)/.test(s)) return 'Security & Compliance';
  if (/(diagram|design|draw)/.test(s)) return 'Diagramming & Design';
  if (/(project|planning|roadmap)/.test(s)) return 'Project Management';
  if (/(productiv|document|content|macro)/.test(s)) return 'Productivity';
  return 'Other';
}

export function parseUpdateStatus(raw: string): UpdateStatus | null {
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  if (s.includes('migrat') || /connect\s*(->|→|to)\s*forge/.test(s)) return 'Connect -> Forge Migration';
  if (s.includes('scope')) return 'Scope Update Pending';
  if (s.includes('available') || s === 'update' || s.includes('upgrade')) return 'Update Available';
  if (s.includes('up to date') || s.includes('current') || s === 'ok') return 'Up to Date';
  return null;
}

export function parseStatus(raw: string): AppStatus | null {
  const s = raw.trim().toLowerCase();
  return APP_STATUSES.find((x) => x.toLowerCase() === s) ?? null;
}

/** Seat count from a tier label such as "500 Users (Annual)"; null for site-wide/unlimited tiers. */
export function seatsFromTier(tier: string): number | null {
  const m = /(\d[\d,.]*)\s*(users?|seats?|agents?)/i.exec(tier);
  return m ? parseNumber(m[1]) : null;
}

function deriveStatus(cycle: BillingCycle, update: UpdateStatus | undefined, expired: boolean): AppStatus {
  if (cycle === 'free') return 'Free';
  if (update === 'Connect -> Forge Migration') return 'Migration Required';
  if (update === 'Scope Update Pending' || expired) return 'Action Required';
  return 'Active';
}

// ---------------------------------------------------------------------------
// Row validation
// ---------------------------------------------------------------------------

/**
 * A validated CSV row. Optional properties that are `undefined` were absent or invalid in the CSV
 * and must not overwrite existing stored values.
 */
export interface ParsedRow {
  row: number;
  appKey: string;
  name: string;
  vendor: string;
  licenseTier: string;
  billableSeats: number | null;
  billingCycle: BillingCycle;
  currentAnnualCost: number;
  appVersion?: string;
  expirationDate?: string | null;
  platform?: AppPlatform;
  status?: AppStatus;
  category?: AppCategory;
  updateStatus?: UpdateStatus;
  projectedTierJumpCost?: number;
  owner?: string;
  costCenter?: string;
  notes?: string;
}

export interface ParseOutcome {
  rows: ParsedRow[];
  issues: RowIssue[];
  totalRows: number;
  unknownHeaders: string[];
}

export function parseImportCsv(text: string): ParseOutcome {
  const issues: RowIssue[] = [];
  const table = parseCsv(text);
  if (table.length === 0) {
    return { rows: [], issues: [{ row: 0, level: 'error', message: 'The file is empty.' }], totalRows: 0, unknownHeaders: [] };
  }
  const [header, ...data] = table;
  const { mapping, unknown } = mapHeaders(header);
  const fields = new Set(mapping.values());

  const missing: string[] = [];
  if (!fields.has('name')) missing.push('name');
  if (!fields.has('vendor') && !fields.has('appKey')) missing.push('vendor (or appKey)');
  if (!fields.has('cost') && !fields.has('annualCost') && !fields.has('monthlyCost')) missing.push('cost');
  if (missing.length) {
    return {
      rows: [],
      issues: [{ row: 0, level: 'error', message: `Missing required column(s): ${missing.join(', ')}.` }],
      totalRows: data.length,
      unknownHeaders: unknown,
    };
  }

  const rows: ParsedRow[] = [];
  const seen = new Map<string, number>();

  const dateIdx = [...mapping].find(([, f]) => f === 'expirationDate')?.[0];
  const dateValues = dateIdx === undefined ? [] : data.map((c) => c[dateIdx] ?? '');
  const { order: dateOrder, guessed } = detectDateOrder(dateValues);
  const ambiguous = dateValues.some((v) => {
    const m = NUMERIC_DATE.exec(v.trim());
    return m && +m[1] <= 12 && +m[2] <= 12 && m[1] !== m[2];
  });
  if (guessed && ambiguous) {
    issues.push({
      row: 0,
      level: 'warning',
      message: `Dates such as 3/4/27 were read as ${dateOrder === 'mdy' ? 'month/day/year' : 'day/month/year'}. Use YYYY-MM-DD to avoid ambiguity.`,
    });
  }

  data.forEach((cells, i) => {
    const rowNo = i + 1;
    const get = (f: CanonicalField): string | undefined => {
      for (const [idx, field] of mapping) if (field === f) return (cells[idx] ?? '').trim();
      return undefined;
    };
    const err = (message: string) => issues.push({ row: rowNo, level: 'error', message });
    const warn = (message: string) => issues.push({ row: rowNo, level: 'warning', message });

    const name = get('name') ?? '';
    const vendor = get('vendor') ?? '';
    const rawKey = get('appKey') ?? '';
    if (!name) return err('App name is required; row skipped.');
    if (!vendor && !rawKey) return err(`"${name}": vendor is required when appKey is missing; row skipped.`);
    if (!vendor) warn(`"${name}": vendor is empty.`);

    // Cost
    let cycle: BillingCycle | null = null;
    const rawCycle = get('billingCycle');
    if (rawCycle) {
      cycle = parseBillingCycle(rawCycle);
      if (!cycle) return err(`"${name}": billing cycle "${rawCycle}" is not monthly, annual or free; row skipped.`);
    }
    let annual: number | null = null;
    const rawAnnual = get('annualCost');
    const rawMonthly = get('monthlyCost');
    const rawCost = get('cost');
    if (rawAnnual) annual = parseNumber(rawAnnual);
    else if (rawMonthly) {
      const m = parseNumber(rawMonthly);
      annual = m === null ? null : monthlyToAnnual(m);
      cycle ??= m === 0 ? 'free' : 'monthly';
    } else if (rawCost) {
      const c = parseNumber(rawCost);
      annual = c === null ? null : cycle === 'monthly' ? monthlyToAnnual(c) : c;
    }
    const costText = rawAnnual || rawMonthly || rawCost;
    if (costText && annual === null) return err(`"${name}": cost "${costText}" is not a number; row skipped.`);
    if (annual === null) {
      if (cycle !== 'free') return err(`"${name}": cost is required for paid apps; row skipped.`);
      annual = 0;
    }
    if (annual < 0) return err(`"${name}": cost cannot be negative; row skipped.`);
    if (!cycle) {
      cycle = annual === 0 ? 'free' : 'annual';
      warn(`"${name}": billing cycle missing; assumed ${cycle}.`);
    }
    if (cycle === 'free' && annual > 0) {
      warn(`"${name}": marked free but has a cost of ${annual}; cost set to 0.`);
      annual = 0;
    }

    const licenseTier = get('licenseTier') ?? '';
    if (!licenseTier) warn(`"${name}": license tier is empty.`);

    let seats: number | null = null;
    const rawSeats = get('billableSeats');
    if (rawSeats) {
      seats = parseNumber(rawSeats);
      if (seats === null) warn(`"${name}": seats "${rawSeats}" is not a number; ignored.`);
    }
    if (seats === null) seats = seatsFromTier(licenseTier);
    if (cycle === 'free') seats = null;

    const parsed: ParsedRow = {
      row: rowNo,
      appKey: rawKey ? normalizeAppKey(rawKey) : deriveAppKey(vendor, name),
      name,
      vendor,
      licenseTier,
      billableSeats: seats,
      billingCycle: cycle,
      currentAnnualCost: round2(annual),
    };

    const rawDate = get('expirationDate');
    if (rawDate !== undefined) {
      if (rawDate === '' || isNoDateMarker(rawDate)) parsed.expirationDate = cycle === 'free' ? null : undefined;
      else {
        const d = parseDate(rawDate, dateOrder);
        if (d) parsed.expirationDate = d;
        else warn(`"${name}": expiration date "${rawDate}" is not a recognised date (use YYYY-MM-DD); existing date kept.`);
      }
    }

    const rawVersion = get('appVersion');
    if (rawVersion) {
      const v = rawVersion.replace(/^v(?=\d)/i, '').slice(0, 64);
      parsed.appVersion = v;
      if (!/\d/.test(v)) warn(`"${name}": version "${rawVersion}" contains no digits; stored as text.`);
    }

    const rawPlatform = get('platform');
    if (rawPlatform) parsed.platform = parsePlatform(rawPlatform);

    const rawUpdate = get('updateStatus');
    if (rawUpdate) {
      const u = parseUpdateStatus(rawUpdate);
      if (u) parsed.updateStatus = u;
      else warn(`"${name}": update status "${rawUpdate}" not recognised; ignored.`);
    }

    const rawStatus = get('status');
    if (rawStatus) {
      const s = parseStatus(rawStatus);
      if (s) parsed.status = s;
      else warn(`"${name}": status "${rawStatus}" not recognised; derived automatically.`);
    }

    const rawCategory = get('category');
    if (rawCategory) parsed.category = parseCategory(rawCategory) ?? undefined;

    const rawJump = get('projectedTierJumpCost');
    if (rawJump) {
      const j = parseNumber(rawJump);
      if (j !== null && j >= 0) parsed.projectedTierJumpCost = round2(j);
      else warn(`"${name}": tier jump cost "${rawJump}" is invalid; ignored.`);
    }

    for (const f of ['owner', 'costCenter', 'notes'] as const) {
      const v = get(f);
      if (v) parsed[f] = v;
    }

    const dup = seen.get(parsed.appKey);
    if (dup !== undefined) {
      warn(`"${name}": duplicate of row ${rows[dup].row} (same app key); this later row wins.`);
      rows[dup] = parsed;
    } else {
      seen.set(parsed.appKey, rows.length);
      rows.push(parsed);
    }
  });

  return { rows, issues, totalRows: data.length, unknownHeaders: unknown };
}

// ---------------------------------------------------------------------------
// Non-destructive upsert
// ---------------------------------------------------------------------------

/** Default projected tier-jump estimate for seat-based apps when the CSV supplies none. */
export const DEFAULT_TIER_JUMP_RATIO = 0.4;

export interface UpsertOutcome {
  /** Records that must be written (new, updated, or whose "new" flag was cleared). */
  toWrite: AppSubscriptionRecord[];
  addedCount: number;
  updatedCount: number;
  hiddenPreservedCount: number;
  newAppKeys: string[];
}

export function upsertRecords(
  existing: Map<string, AppSubscriptionRecord>,
  rows: ParsedRow[],
  importId: string,
  nowIso: string,
): UpsertOutcome {
  const toWrite = new Map<string, AppSubscriptionRecord>();
  const newAppKeys: string[] = [];
  let updatedCount = 0;
  let hiddenPreservedCount = 0;

  for (const r of rows) {
    const prev = existing.get(r.appKey);
    if (!prev) {
      const updateStatus = r.updateStatus ?? (r.platform === 'Connect' ? 'Connect -> Forge Migration' : 'Up to Date');
      const expirationDate = r.expirationDate ?? null;
      const rec: AppSubscriptionRecord = {
        appKey: r.appKey,
        name: r.name,
        vendor: r.vendor,
        category: r.category ?? 'Other',
        platform: r.platform ?? 'Unknown',
        status: r.status ?? deriveStatus(r.billingCycle, updateStatus, false),
        licenseTier: r.licenseTier,
        appVersion: r.appVersion ?? '',
        billableSeats: r.billableSeats,
        billingCycle: r.billingCycle,
        expirationDate,
        updateStatus,
        currentAnnualCost: r.currentAnnualCost,
        projectedTierJumpCost:
          r.projectedTierJumpCost ??
          (r.billableSeats !== null && r.currentAnnualCost > 0 ? round2(r.currentAnnualCost * DEFAULT_TIER_JUMP_RATIO) : 0),
        costCenter: r.costCenter ?? '',
        owner: r.owner ?? '',
        notes: r.notes ?? '',
        visible: true,
        visibilityLocked: false,
        firstSeenImportId: importId,
        lastUpdatedImportId: importId,
        updatedAt: nowIso,
        isNewInLastImport: true,
      };
      toWrite.set(rec.appKey, rec);
      newAppKeys.push(rec.appKey);
      continue;
    }

    const updateStatus = r.updateStatus ?? prev.updateStatus;
    const rec: AppSubscriptionRecord = {
      ...prev,
      // Imported billing / catalogue fields are always refreshed.
      name: r.name,
      vendor: r.vendor || prev.vendor,
      licenseTier: r.licenseTier || prev.licenseTier,
      // Version is catalogue data: refreshed when the CSV has it, otherwise kept.
      appVersion: r.appVersion ?? prev.appVersion ?? '',
      billableSeats: r.billableSeats,
      billingCycle: r.billingCycle,
      expirationDate: r.expirationDate === undefined ? prev.expirationDate : r.expirationDate,
      currentAnnualCost: r.currentAnnualCost,
      platform: r.platform ?? prev.platform,
      updateStatus,
      projectedTierJumpCost: r.projectedTierJumpCost ?? prev.projectedTierJumpCost,
      status: r.status ?? (prev.status === 'Inactive' ? 'Inactive' : deriveStatus(r.billingCycle, updateStatus, false)),
      // Curated metadata: only filled in when currently empty.
      category: prev.category === 'Other' && r.category ? r.category : prev.category,
      costCenter: prev.costCenter || r.costCenter || '',
      owner: prev.owner || r.owner || '',
      notes: prev.notes || r.notes || '',
      // Visibility is owned by the Editing View and never touched by imports.
      visible: prev.visible,
      visibilityLocked: prev.visibilityLocked,
      firstSeenImportId: prev.firstSeenImportId,
      lastUpdatedImportId: importId,
      updatedAt: nowIso,
      isNewInLastImport: false,
    };
    if (!prev.visible) hiddenPreservedCount++;
    updatedCount++;
    toWrite.set(rec.appKey, rec);
  }

  // Apps that were "new" in a previous import lose the flag.
  for (const prev of existing.values()) {
    if (prev.isNewInLastImport && !toWrite.has(prev.appKey)) {
      toWrite.set(prev.appKey, { ...prev, isNewInLastImport: false });
    }
  }

  return { toWrite: [...toWrite.values()], addedCount: newAppKeys.length, updatedCount, hiddenPreservedCount, newAppKeys };
}

// ---------------------------------------------------------------------------
// Export & template
// ---------------------------------------------------------------------------

export const EXPORT_HEADERS = [
  'appKey', 'name', 'vendor', 'appVersion', 'category', 'platform', 'status', 'licenseTier', 'billableSeats', 'billingCycle',
  'expirationDate', 'daysRemaining', 'updateStatus', 'currentAnnualCost', 'forecastedRenewal', 'costCenter', 'owner', 'notes',
];

const CONFLUENCE_TEMPLATE = toCsv(
  ['appKey', 'name', 'vendor', 'version', 'category', 'licenseTier', 'billingCycle', 'expirationDate', 'cost', 'platform', 'updateStatus'],
  [
    ['com.onresolve.confluence.groovy.groovyrunner', 'ScriptRunner for Confluence', 'Adaptavist', '9.21.0', 'Utilities & Admin', '500 Users (Annual)', 'annual', '2027-01-18', 14200, 'Forge', 'Scope Update Pending'],
    ['', 'draw.io Diagrams for Confluence', 'draw.io', '24.7.5', 'Diagramming & Design', '500 Users (Annual)', 'annual', '2027-03-02', 8150, 'Forge', 'Up to Date'],
    ['', 'Comala Document Management', 'Appfire', '7.3.1', 'Security & Compliance', '500 Users (Monthly)', 'monthly', '2027-01-05', 540, 'Connect', 'Connect -> Forge Migration'],
    ['', 'Table Filter, Charts & Spreadsheets', 'Stiltsoft', '11.4.2', 'Productivity', '500 Users (Annual)', 'annual', '2027-06-30', 6900, 'Forge', 'Update Available'],
    ['', 'Mermaid Diagrams Lite', 'Example Vendor', '2.0.3', 'Diagramming & Design', 'Free', 'free', '', 0, 'Forge', 'Up to Date'],
  ],
);

const JIRA_TEMPLATE = toCsv(
  ['appKey', 'name', 'vendor', 'version', 'category', 'licenseTier', 'billingCycle', 'expirationDate', 'cost', 'platform', 'updateStatus'],
  [
    ['com.onresolve.jira.groovy.groovyrunner', 'ScriptRunner for Jira', 'Adaptavist', '9.30.0', 'Utilities & Admin', '500 Users (Annual)', 'annual', '2027-01-28', 18900, 'Forge', 'Scope Update Pending'],
    ['', 'Tempo Timesheets', 'Tempo Software', '15.2.0', 'Project Management', '500 Users (Annual)', 'annual', '2027-02-20', 21400, 'Connect', 'Connect -> Forge Migration'],
    ['', 'Time in Status', 'OBSS', '6.4.1', 'Productivity', '500 Users (Monthly)', 'monthly', '2026-12-29', 260, 'Forge', 'Up to Date'],
    ['', 'Issue Templates Lite', 'Example Labs', '1.3.0', 'Productivity', 'Free', 'free', '', 0, 'Forge', 'Up to Date'],
  ],
);

/** Example CSV offered for download in each command center. */
export function sampleCsvTemplate(product: Product): string {
  return product === 'jira' ? JIRA_TEMPLATE : CONFLUENCE_TEMPLATE;
}
