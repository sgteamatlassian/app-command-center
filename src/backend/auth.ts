// Server-side authorisation using the calling user's own Confluence permissions (asUser).

import api, { route } from '@forge/api';
import type { AccessSettings, AccessUser, AccessGroup } from '../shared/types';
import { isAdminGroupMember, isGrantedViewAccess, type MemberGroup } from './access';

export class ForbiddenError extends Error {
  constructor(message = 'Only Confluence administrators can perform this action.') {
    super(message);
    this.name = 'ForbiddenError';
  }
}

/** Forge raises this when the user has not (yet) consented to the app's scopes. */
export function isNeedsAuthentication(e: unknown): boolean {
  return e instanceof Error && e.name === 'NEEDS_AUTHENTICATION_ERR';
}

export const NO_VIEW_ACCESS_MESSAGE =
  'You do not have access to App Command Center. Ask a Confluence administrator to grant you access.';

const JSON_HEADERS = { headers: { Accept: 'application/json' } };

async function adminByOperations(): Promise<boolean> {
  const res = await api.asUser().requestConfluence(route`/wiki/rest/api/user/current?expand=operations`, JSON_HEADERS);
  if (!res.ok) return false;
  const body = (await res.json()) as { operations?: { operation: string; targetType: string }[] };
  return !!body.operations?.some((o) => o.operation === 'administer' && o.targetType === 'application');
}

async function memberGroupsOf(accountId: string): Promise<MemberGroup[]> {
  const groups: MemberGroup[] = [];
  let start = 0;
  // Page through memberships (most users have far fewer than 200).
  for (let page = 0; page < 10; page++) {
    const res = await api
      .asUser()
      .requestConfluence(route`/wiki/rest/api/user/memberof?accountId=${accountId}&start=${start}&limit=200`, JSON_HEADERS);
    if (!res.ok) break;
    const body = (await res.json()) as { results?: { name: string; id?: string }[]; size?: number };
    const results = body.results ?? [];
    groups.push(...results.map((g) => ({ name: g.name, id: g.id })));
    if (results.length < 200) break;
    start += 200;
  }
  return groups;
}

export interface Caller {
  accountId: string | undefined;
  isAdmin: boolean;
  canView: boolean;
}

/**
 * Resolves what the calling user may do. Admins always can view; others need a direct or group grant.
 * Fails closed: any error means no admin rights and no view access.
 */
export async function resolveCaller(accountId: string | undefined, access: AccessSettings | null): Promise<Caller> {
  if (!accountId) return { accountId, isAdmin: false, canView: false };
  try {
    let groups: MemberGroup[] | null = null;
    const loadGroups = async () => (groups ??= await memberGroupsOf(accountId));

    const isAdmin = (await adminByOperations()) || isAdminGroupMember(await loadGroups());
    if (isAdmin) return { accountId, isAdmin, canView: true };
    if (!access || (access.users.length === 0 && access.groups.length === 0)) return { accountId, isAdmin, canView: false };
    const needGroups = access.groups.length > 0;
    return { accountId, isAdmin, canView: isGrantedViewAccess(accountId, needGroups ? await loadGroups() : [], access) };
  } catch (e) {
    if (isNeedsAuthentication(e)) throw e;
    console.warn('Access check failed', e);
    return { accountId, isAdmin: false, canView: false };
  }
}

export async function isConfluenceAdmin(accountId: string | undefined): Promise<boolean> {
  return (await resolveCaller(accountId, null)).isAdmin;
}

export async function requireAdmin(accountId: string | undefined): Promise<void> {
  if (!(await isConfluenceAdmin(accountId))) throw new ForbiddenError();
}

// ---------------------------------------------------------------------------
// Directory search for the Access settings (admin only, called asUser)
// ---------------------------------------------------------------------------

function cleanQuery(q: unknown): string {
  return typeof q === 'string' ? q.replace(/["\\]/g, '').trim().slice(0, 100) : '';
}

export async function searchUsers(query: unknown): Promise<AccessUser[]> {
  const q = cleanQuery(query);
  if (q.length < 2) return [];
  const cql = `type=user and user.fullname~"${q}"`;
  const res = await api.asUser().requestConfluence(route`/wiki/rest/api/search/user?cql=${cql}&limit=10`, JSON_HEADERS);
  if (!res.ok) throw new Error(`User search failed (${res.status}).`);
  const body = (await res.json()) as {
    results?: { user?: { accountId?: string; displayName?: string; publicName?: string; accountType?: string } }[];
  };
  return (body.results ?? [])
    .map((r) => r.user)
    .filter((u): u is NonNullable<typeof u> => !!u?.accountId && u.accountType !== 'app')
    .map((u) => ({ accountId: u.accountId as string, displayName: u.displayName || u.publicName || (u.accountId as string) }));
}

export async function searchGroups(query: unknown): Promise<AccessGroup[]> {
  const q = cleanQuery(query);
  if (q.length < 1) return [];
  const res = await api.asUser().requestConfluence(route`/wiki/rest/api/group/picker?query=${q}&limit=10`, JSON_HEADERS);
  if (!res.ok) throw new Error(`Group search failed (${res.status}).`);
  const body = (await res.json()) as { results?: { name: string; id?: string }[] };
  return (body.results ?? []).map((g) => ({ groupId: g.id ?? '', name: g.name }));
}
