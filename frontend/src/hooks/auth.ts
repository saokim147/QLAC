import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getCurrentUser, logoutSession } from '@/api/auth';
import { CUSTODIANS } from '@/reference-data';
import { useWorkspaceStore } from '@/stores/workspace-store';
import type { CurrentUser } from '@/types/auth';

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

export function useIsAdmin(): boolean {
  const { data } = useQuery({
    ...currentUserQueryOptions,
    select: (user) => user.isAdmin,
  });
  return data ?? false;
}

type CustodianScope = Pick<CurrentUser, 'allowedCustodianIds' | 'primaryCustodianId'> &
  Partial<Pick<CurrentUser, 'isAdmin' | 'isOnboarded'>>;

/**
 * Custodians the user may work as: every known custodian for an onboarded user (roles decide
 * what they may do, not where), else the assigned ones.
 */
export function getSelectableCustodianIds(user: CustodianScope | undefined): number[] {
  if (!user) return [];
  return user.isAdmin || user.isOnboarded ? CUSTODIANS.map((c) => c.id) : user.allowedCustodianIds;
}

export function resolveActiveCustodianId(
  selectedCustodianId: number | null,
  user: CustodianScope | undefined,
): number {
  if (!user) return 1;
  const selectable = getSelectableCustodianIds(user);
  if (selectedCustodianId !== null && selectable.includes(selectedCustodianId)) {
    return selectedCustodianId;
  }
  return user.primaryCustodianId ?? selectable[0] ?? 1;
}

export function useActiveCustodianId(): number {
  const selectedCustodianId = useWorkspaceStore((s) => s.selectedCustodianId);
  const { data: user } = useCurrentUser();
  return resolveActiveCustodianId(selectedCustodianId, user);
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
        window.location.reload();
      }
    },
  });
}
