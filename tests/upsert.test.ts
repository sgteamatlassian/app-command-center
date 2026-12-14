import { describe, expect, it } from 'vitest';
import { parseImportCsv, upsertRecords } from '../src/backend/csvImport';
import type { AppSubscriptionRecord } from '../src/shared/types';

const NOW = '2026-12-14T07:14:00.000Z';

function existingRecord(overrides: Partial<AppSubscriptionRecord> = {}): AppSubscriptionRecord {
  return {
    appKey: 'adaptavist::scriptrunner-for-confluence',
    name: 'ScriptRunner for Confluence',
    vendor: 'Adaptavist',
    category: 'Utilities & Admin',
    platform: 'Forge',
    status: 'Active',
    licenseTier: '500 Users (Annual)',
    billableSeats: 500,
    billingCycle: 'annual',
    expirationDate: '2027-01-18',
    updateStatus: 'Scope Update Pending',
    currentAnnualCost: 14200,
    projectedTierJumpCost: 6000,
    costCenter: 'IT Ops',
    owner: 'Marcus D.',
    notes: 'Renewal negotiated by procurement',
    visible: false,
    visibilityLocked: true,
    firstSeenImportId: 'csv-1',
    lastUpdatedImportId: 'csv-1',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

const CSV = [
  'name,vendor,licenseTier,billingCycle,expirationDate,cost,platform,owner,costCenter,notes',
  'ScriptRunner for Confluence,Adaptavist,1000 Users (Annual),annual,2028-01-18,19800,Forge,Somebody Else,Other CC,CSV note',
  'Brand New App,New Vendor,100 Users (Annual),annual,2027-05-01,1000,Connect,,,',
].join('\n');

describe('non-destructive upsert', () => {
  const prev = existingRecord();
  const parsed = parseImportCsv(CSV);
  const outcome = upsertRecords(new Map([[prev.appKey, prev]]), parsed.rows, 'csv-2', NOW);
  const byKey = new Map(outcome.toWrite.map((r) => [r.appKey, r]));
  const updated = byKey.get(prev.appKey)!;
  const added = byKey.get('new-vendor::brand-new-app')!;

  it('overwrites imported billing and catalogue fields', () => {
    expect(updated).toMatchObject({
      licenseTier: '1000 Users (Annual)',
      billableSeats: 1000,
      expirationDate: '2028-01-18',
      currentAnnualCost: 19800,
      lastUpdatedImportId: 'csv-2',
      firstSeenImportId: 'csv-1',
      updatedAt: NOW,
    });
  });

  it('preserves visible, visibilityLocked, owner, costCenter and notes', () => {
    expect(updated.visible).toBe(false);
    expect(updated.visibilityLocked).toBe(true);
    expect(updated.owner).toBe('Marcus D.');
    expect(updated.costCenter).toBe('IT Ops');
    expect(updated.notes).toBe('Renewal negotiated by procurement');
    expect(updated.isNewInLastImport).toBe(false);
  });

  it('preserves updateStatus when the CSV omits it', () => {
    expect(updated.updateStatus).toBe('Scope Update Pending');
  });

  it('defaults brand-new apps to visible, unlocked and flagged as new', () => {
    expect(added).toMatchObject({ visible: true, visibilityLocked: false, isNewInLastImport: true, firstSeenImportId: 'csv-2' });
    expect(added.platform).toBe('Connect');
    expect(added.updateStatus).toBe('Connect -> Forge Migration');
    expect(added.status).toBe('Migration Required');
    expect(outcome.newAppKeys).toEqual(['new-vendor::brand-new-app']);
  });

  it('reports counts for the import history', () => {
    expect(outcome.addedCount).toBe(1);
    expect(outcome.updatedCount).toBe(1);
    expect(outcome.hiddenPreservedCount).toBe(1);
  });

  it('fills empty curated fields from the CSV but never overwrites set ones', () => {
    const blank = existingRecord({ owner: '', costCenter: '', notes: '', visible: true, visibilityLocked: false });
    const r = upsertRecords(new Map([[blank.appKey, blank]]), parsed.rows, 'csv-3', NOW).toWrite.find((x) => x.appKey === blank.appKey)!;
    expect(r).toMatchObject({ owner: 'Somebody Else', costCenter: 'Other CC', notes: 'CSV note', visible: true });
  });

  it('keeps the existing expiration date when the CSV date is invalid', () => {
    const rows = parseImportCsv('name,vendor,cost,billingCycle,expirationDate\nScriptRunner for Confluence,Adaptavist,15000,annual,not-a-date').rows;
    const r = upsertRecords(new Map([[prev.appKey, prev]]), rows, 'csv-4', NOW).toWrite[0];
    expect(r.expirationDate).toBe('2027-01-18');
    expect(r.currentAnnualCost).toBe(15000);
  });

  it('clears the "new" flag on apps that were new in a previous import', () => {
    const wasNew = existingRecord({ appKey: 'x::y', name: 'Y', vendor: 'X', isNewInLastImport: true });
    const out = upsertRecords(new Map([[wasNew.appKey, wasNew]]), [], 'csv-5', NOW);
    expect(out.toWrite).toEqual([{ ...wasNew, isNewInLastImport: false }]);
  });

  it('is idempotent for visibility across repeated imports', () => {
    let store = new Map([[prev.appKey, prev]]);
    for (const id of ['a', 'b', 'c']) {
      for (const r of upsertRecords(store, parsed.rows, id, NOW).toWrite) store.set(r.appKey, r);
    }
    expect(store.get(prev.appKey)!.visible).toBe(false);
    expect(store.get('new-vendor::brand-new-app')!.visible).toBe(true);
    expect(store.get('new-vendor::brand-new-app')!.isNewInLastImport).toBe(false);
    store = new Map();
  });
});

describe('app version on re-import', () => {
  const prev = existingRecord({ appVersion: '9.20.0' });
  const run = (csv: string) => upsertRecords(new Map([[prev.appKey, prev]]), parseImportCsv(csv).rows, 'csv-v', NOW).toWrite[0];

  it('refreshes the version when the CSV provides one', () => {
    expect(run('name,vendor,cost,billingCycle,version\nScriptRunner for Confluence,Adaptavist,1,annual,9.21.0').appVersion).toBe('9.21.0');
  });

  it('keeps the stored version when the CSV omits it', () => {
    expect(run('name,vendor,cost,billingCycle\nScriptRunner for Confluence,Adaptavist,1,annual').appVersion).toBe('9.20.0');
  });

  it('defaults new apps without a version to an empty string', () => {
    const out = upsertRecords(new Map(), parseImportCsv('name,vendor,cost,billingCycle\nNew,V,1,annual').rows, 'csv-v', NOW);
    expect(out.toWrite[0].appVersion).toBe('');
  });
});
