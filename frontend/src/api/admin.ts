import { request } from '@/api/client';
import type { AccessChange, NewRole, Role, RoleDetails, UserDetail, UserListQuery, UserSummary } from '@/types/admin';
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

export function assignUserRoles(id: string, roles: string[]) {
  return request<void>({
    url: `/admin/users/${encodeURIComponent(id)}/roles`,
    method: 'PUT',
    data: { roles },
  });
}

export function listRoles() {
  return request<Role[]>({ url: '/admin/roles' });
}

export function createRole(role: NewRole) {
  return request<string>({ url: '/admin/roles', method: 'POST', data: role });
}

export function updateRole(name: string, payload: RoleDetails & Pick<Role, 'version'>) {
  return request<void>({ url: `/admin/roles/${encodeURIComponent(name)}`, method: 'PUT', data: payload });
}

export function deleteRole({ name, version }: Pick<Role, 'name' | 'version'>) {
  return request<void>({
    url: `/admin/roles/${encodeURIComponent(name)}`,
    method: 'DELETE',
    params: { expectedVersion: version },
  });
}

export function listAccessChanges(page: number, pageSize: number) {
  return request<PagedList<AccessChange>>({ url: '/admin/access-changes', params: { page, pageSize } });
}
