// Pure access-control rules (no Forge APIs) so they can be unit tested.

import type { AccessGroup, AccessSettings, AccessUser } from '../shared/types';

/** Group names that grant admin rights when the Confluence "administer" operation is unavailable. */
export const ADMIN_GROUPS = ['confluence-administrators', 'confluence-admins', 'site-admins', 'administrators'];

export interface MemberGroup {
  id?: string;
  name: string;
}

export function isAdminGroupMember(groups: MemberGroup[]): boolean {
  return groups.some((g) => ADMIN_GROUPS.includes(g.name.toLowerCase()));
}

/** True when the user is listed directly or belongs to a listed group (matched by id, else by name). */
export function isGrantedViewAccess(accountId: string, memberGroups: MemberGroup[], access: AccessSettings): boolean {
  if (access.users.some((u) => u.accountId === accountId)) return true;
  return access.groups.some((g) =>
    memberGroups.some((m) => (m.id && g.groupId ? m.id === g.groupId : m.name.toLowerCase() === g.name.toLowerCase())),
  );
}

const MAX_ENTRIES = 200;

/** Validates and de-duplicates an access settings payload coming from the UI. */
export function sanitizeAccessSettings(input: unknown, updatedBy: string, nowIso: string): AccessSettings {
  const raw = (input ?? {}) as { users?: unknown; groups?: unknown };
  const users = new Map<string, AccessUser>();
  for (const u of Array.isArray(raw.users) ? raw.users : []) {
    const accountId = typeof u?.accountId === 'string' ? u.accountId.trim() : '';
    if (!/^[A-Za-z0-9:_-]{1,128}$/.test(accountId)) continue;
    const displayName = typeof u?.displayName === 'string' ? u.displayName.trim().slice(0, 200) : accountId;
    users.set(accountId, { accountId, displayName: displayName || accountId });
  }
  const groups = new Map<string, AccessGroup>();
  for (const g of Array.isArray(raw.groups) ? raw.groups : []) {
    const name = typeof g?.name === 'string' ? g.name.trim().slice(0, 255) : '';
    const groupId = typeof g?.groupId === 'string' ? g.groupId.trim().slice(0, 128) : '';
    if (!name) continue;
    groups.set((groupId || name).toLowerCase(), { groupId, name });
  }
  if (users.size > MAX_ENTRIES || groups.size > MAX_ENTRIES) {
    throw new Error(`At most ${MAX_ENTRIES} users and ${MAX_ENTRIES} groups can be granted access.`);
  }
  return {
    users: [...users.values()].sort((a, b) => a.displayName.localeCompare(b.displayName)),
    groups: [...groups.values()].sort((a, b) => a.name.localeCompare(b.name)),
    updatedAt: nowIso,
    updatedBy,
  };
}
