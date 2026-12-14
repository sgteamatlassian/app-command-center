import { describe, expect, it } from 'vitest';
import { isAdminGroupMember, isGrantedViewAccess, sanitizeAccessSettings } from '../src/backend/access';
import { DEFAULT_ACCESS, type AccessSettings } from '../src/shared/types';

const NOW = '2026-12-14T10:00:00.000Z';
const access = (o: Partial<AccessSettings>): AccessSettings => ({ ...DEFAULT_ACCESS, ...o });

describe('view access', () => {
  it('grants nobody but admins by default', () => {
    expect(isGrantedViewAccess('acc-1', [{ id: 'g1', name: 'finance' }], DEFAULT_ACCESS)).toBe(false);
  });

  it('grants individually listed users', () => {
    const a = access({ users: [{ accountId: 'acc-1', displayName: 'Ana' }] });
    expect(isGrantedViewAccess('acc-1', [], a)).toBe(true);
    expect(isGrantedViewAccess('acc-2', [], a)).toBe(false);
  });

  it('grants members of listed groups, matching by id first', () => {
    const a = access({ groups: [{ groupId: 'g-fin', name: 'finance' }] });
    expect(isGrantedViewAccess('acc-9', [{ id: 'g-fin', name: 'renamed-finance' }], a)).toBe(true);
    // Same name but a different id is a different group.
    expect(isGrantedViewAccess('acc-9', [{ id: 'g-other', name: 'finance' }], a)).toBe(false);
  });

  it('falls back to case-insensitive name matching when ids are missing', () => {
    const a = access({ groups: [{ groupId: '', name: 'Procurement' }] });
    expect(isGrantedViewAccess('acc-9', [{ name: 'procurement' }], a)).toBe(true);
  });

  it('recognises admin groups', () => {
    expect(isAdminGroupMember([{ name: 'Confluence-Administrators' }])).toBe(true);
    expect(isAdminGroupMember([{ name: 'confluence-users' }])).toBe(false);
  });
});

describe('sanitizeAccessSettings', () => {
  it('de-duplicates, trims, sorts and stamps the change', () => {
    const out = sanitizeAccessSettings(
      {
        users: [
          { accountId: ' 712020:abc ', displayName: 'Zed' },
          { accountId: '712020:abc', displayName: 'Zed again' },
          { accountId: '5b10a2844c20165700ede21g', displayName: 'Ana' },
        ],
        groups: [
          { groupId: 'g1', name: 'Finance' },
          { groupId: 'G1', name: 'Finance dup' },
          { groupId: '', name: 'Procurement' },
        ],
      },
      'admin-1',
      NOW,
    );
    expect(out.users.map((u) => u.displayName)).toEqual(['Ana', 'Zed again']);
    expect(out.groups.map((g) => g.name)).toEqual(['Finance dup', 'Procurement']);
    expect(out).toMatchObject({ updatedAt: NOW, updatedBy: 'admin-1' });
  });

  it('drops malformed entries', () => {
    const out = sanitizeAccessSettings(
      { users: [{ accountId: 'bad id with spaces' }, { accountId: 42 }, null], groups: [{ name: '' }, 'x'] },
      'admin-1',
      NOW,
    );
    expect(out.users).toEqual([]);
    expect(out.groups).toEqual([]);
  });

  it('treats a missing payload as "admins only"', () => {
    expect(sanitizeAccessSettings(undefined, 'a', NOW)).toMatchObject({ users: [], groups: [] });
  });
});
