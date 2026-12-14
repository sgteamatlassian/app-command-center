import { describe, expect, it } from 'vitest';
import { DEFAULT_INVENTORY_COLUMNS, sanitizeColumns } from '../src/shared/columns';

describe('inventory column selection', () => {
  it('defaults to the original nine columns', () => {
    expect(DEFAULT_INVENTORY_COLUMNS).toEqual([
      'name', 'appVersion', 'status', 'licenseTier', 'expirationDate', 'updateStatus', 'currentAnnualCost', 'forecast', 'costCenter',
    ]);
  });

  it('keeps order, drops unknown and duplicate keys, and pins the name first', () => {
    expect(sanitizeColumns(['notes', 'status', 'bogus', 'status', 'name'])).toEqual(['name', 'notes', 'status']);
  });

  it('falls back to defaults for unusable input', () => {
    expect(sanitizeColumns(undefined)).toEqual(DEFAULT_INVENTORY_COLUMNS);
    expect(sanitizeColumns('status')).toEqual(DEFAULT_INVENTORY_COLUMNS);
    expect(sanitizeColumns(['name'])).toEqual(DEFAULT_INVENTORY_COLUMNS);
  });
});
