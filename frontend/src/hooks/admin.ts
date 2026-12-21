import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { getUser, listUsers } from '@/api/admin';
import type { UserListQuery } from '@/types/admin';

/** Cache keys of user administration. */
export const adminKeys = {
  users: ['admin', 'users'] as const,
  userPage: (query: UserListQuery) => ['admin', 'users', 'page', query] as const,
  user: (id: string) => ['admin', 'users', 'detail', id] as const,
};

/** One page of the user list; the previous page stays visible while the next one loads. */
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
