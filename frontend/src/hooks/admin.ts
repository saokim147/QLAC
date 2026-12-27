import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  assignUserCustodian,
  assignUserRoles,
  createRole,
  deleteRole,
  getUser,
  listAccessChanges,
  listRoles,
  listUsers,
  updateRole,
} from '@/api/admin';
import type { Role, RoleDetails, UserListQuery } from '@/types/admin';

export const adminKeys = {
  users: ['admin', 'users'] as const,
  userPage: (query: UserListQuery) => ['admin', 'users', 'page', query] as const,
  user: (id: string) => ['admin', 'users', 'detail', id] as const,
  roles: ['admin', 'roles'] as const,
  changes: ['admin', 'changes'] as const,
  changePage: (page: number) => ['admin', 'changes', page] as const,
};

export function useUsers(query: UserListQuery) {
  return useQuery({
    queryKey: adminKeys.userPage(query),
    queryFn: () => listUsers(query),
    placeholderData: keepPreviousData,
  });
}

export function useUser(id: string | null) {
  return useQuery({
    queryKey: adminKeys.user(id ?? ''),
    queryFn: () => getUser(id!),
    enabled: id !== null,
  });
}

export function useAssignUserCustodian() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, custodianId }: { id: string; custodianId: number | null }) =>
      assignUserCustodian(id, custodianId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminKeys.users });
    },
  });
}

export function useAssignUserRoles() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, roles }: { id: string; roles: string[] }) => assignUserRoles(id, roles),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminKeys.users });
      void queryClient.invalidateQueries({ queryKey: adminKeys.changes });
    },
  });
}

const CHANGES_PAGE_SIZE = 10;

export function useRoles(enabled = true) {
  return useQuery({ queryKey: adminKeys.roles, queryFn: listRoles, enabled });
}

export function useAccessChanges(page: number) {
  return useQuery({
    queryKey: adminKeys.changePage(page),
    queryFn: () => listAccessChanges(page, CHANGES_PAGE_SIZE),
    placeholderData: keepPreviousData,
  });
}

function useRoleMutation<TVariables>(mutationFn: (variables: TVariables) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: adminKeys.roles });
      void queryClient.invalidateQueries({ queryKey: adminKeys.changes });
    },
  });
}

export const useCreateRole = () => useRoleMutation(createRole);

export const useUpdateRole = () =>
  useRoleMutation(({ name, payload }: { name: string; payload: RoleDetails & Pick<Role, 'version'> }) =>
    updateRole(name, payload),
  );

export const useDeleteRole = () => useRoleMutation(deleteRole);
