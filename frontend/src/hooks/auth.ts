import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getCurrentUser,
  loginWithCredentials,
  logoutSession,
  registerAccount,
} from '@/api/auth';
import { useWorkspaceStore } from '@/stores/workspace-store';
import {
  ANONYMOUS_USER,
  type CurrentUser,
  type LoginRequest,
  type RegisterRequest,
} from '@/types/auth';

export const AUTH_ME_QUERY_KEY = ['auth', 'me'] as const;

export const currentUserQueryOptions = queryOptions({
  queryKey: AUTH_ME_QUERY_KEY,
  queryFn: getCurrentUser,
  staleTime: 30_000,
  retry: false,
});

export function useCurrentUser() {
  return useQuery(currentUserQueryOptions);
}

export function useActiveUsername(): string {
  const { data } = useQuery({
    ...currentUserQueryOptions,
    select: (user) => user.username ?? '',
  });
  return data ?? '';
}

export function useCanEditCatalog(): boolean {
  const { data } = useQuery({
    ...currentUserQueryOptions,
    select: (user) => user.canEditCatalog,
  });
  return data ?? false;
}

export function useCanOperateCustody(): boolean {
  const { data } = useQuery({
    ...currentUserQueryOptions,
    select: (user) => user.canOperateCustody,
  });
  return data ?? false;
}

export function resolveActiveCustodianId(
  selectedCustodianId: number | null,
  user: Pick<CurrentUser, 'allowedCustodianIds' | 'primaryCustodianId'> | undefined,
): number {
  if (!user) return 1;
  if (selectedCustodianId !== null && user.allowedCustodianIds.includes(selectedCustodianId)) {
    return selectedCustodianId;
  }
  return user.primaryCustodianId ?? user.allowedCustodianIds[0] ?? 1;
}

export function useActiveCustodianId(): number {
  const selectedCustodianId = useWorkspaceStore((s) => s.selectedCustodianId);
  const { data: user } = useCurrentUser();
  return resolveActiveCustodianId(selectedCustodianId, user);
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: LoginRequest) => loginWithCredentials(payload),
    onSuccess: (user) => {
      useWorkspaceStore.getState().reset();
      queryClient.clear();
      queryClient.setQueryData(AUTH_ME_QUERY_KEY, user);
    },
  });
}

export function useRegister() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: RegisterRequest) => registerAccount(payload),
    onSuccess: (user) => {
      useWorkspaceStore.getState().reset();
      queryClient.clear();
      queryClient.setQueryData(AUTH_ME_QUERY_KEY, user);
    },
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => logoutSession('/'),
    onSuccess: (res) => {
      useWorkspaceStore.getState().reset();
      queryClient.clear();
      if (res.logoutUrl) {
        window.location.assign(res.logoutUrl);
      } else {
        queryClient.setQueryData(AUTH_ME_QUERY_KEY, ANONYMOUS_USER);
      }
    },
  });
}
