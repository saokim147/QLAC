import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { assignUserCustodian, assignUserRoles, getUser, listUsers } from '@/api/admin';
import type { AssignableRole, UserListQuery } from '@/types/admin';

export const adminKeys = {
  users: ['admin', 'users'] as const,
  userPage: (query: UserListQuery) => ['admin', 'users', 'page', query] as const,
  user: (id: string) => ['admin', 'users', 'detail', id] as const,
};

export function useUsers(query: UserListQuery, enabled = true) {
  return useQuery({
    queryKey: adminKeys.userPage(query),
    queryFn: () => listUsers(query),
    placeholderData: keepPreviousData,
    enabled,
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
    mutationFn: ({ id, roles }: { id: string; roles: AssignableRole[] }) => assignUserRoles(id, roles),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminKeys.users });
    },
  });
}
