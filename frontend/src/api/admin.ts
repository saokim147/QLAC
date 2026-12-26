import { request } from '@/api/client';
import type { AssignableRole, UserDetail, UserListQuery, UserSummary } from '@/types/admin';
import type { PagedList } from '@/types/api';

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

export function assignUserCustodian(id: string, custodianId: number | null) {
  return request<void>({
    url: `/admin/users/${encodeURIComponent(id)}/custodian`,
    method: 'PUT',
    data: { custodianId },
  });
}

export function assignUserRoles(id: string, roles: AssignableRole[]) {
  return request<void>({
    url: `/admin/users/${encodeURIComponent(id)}/roles`,
    method: 'PUT',
    data: { roles },
  });
}
