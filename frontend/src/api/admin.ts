import { request } from '@/api/client';
import type { AssignableRole, UserDetail, UserListQuery, UserSummary } from '@/types/admin';
import type { PagedList } from '@/types/api';

/** One page of Keycloak users, filtered by the server. */
export function listUsers(query: UserListQuery) {
  return request<PagedList<UserSummary>>({
    url: '/admin/users',
    params: {
      page: query.page,
      pageSize: query.pageSize,
      search: query.search || undefined,
      role: query.role,
      enabled: query.enabled,
    },
  });
}

export function getUser(id: string) {
  return request<UserDetail>({ url: `/admin/users/${encodeURIComponent(id)}` });
}

/** Replaces the user's business roles; the server never grants or revokes `admin` here. */
export function assignUserRoles(id: string, roles: AssignableRole[]) {
  return request<void>({
    url: `/admin/users/${encodeURIComponent(id)}/roles`,
    method: 'PUT',
    data: { roles },
  });
}
