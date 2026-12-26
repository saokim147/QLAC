import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getCurrentUser, logoutSession } from '@/api/auth';
import { CUSTODIANS, getSubordinates, getUnitsBelow, HEADQUARTERS_ID, type CustodianRef } from '@/reference-data';
import { useWorkspaceStore } from '@/stores/workspace-store';
import type { CurrentUser } from '@/types/auth';
import type { PublicationTemplate } from '@/types/catalog';
import type { Permission } from '@/types/permissions';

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

export function useHasPermission(permission: Permission): boolean {
  const { data } = useQuery({
    ...currentUserQueryOptions,
    select: (user) => user.permissions.includes(permission),
  });
  return data ?? false;
}

export function useCanEditTemplate(): (template: TemplateOwnership | undefined) => boolean {
  const { data: user } = useCurrentUser();
  return (template) => canEditTemplate(user, template);
}

export function useCan(permission: Permission): boolean {
  const activeCustodianId = useActiveCustodianId();
  const { data: user } = useCurrentUser();
  return (user?.permissions.includes(permission) ?? false) && canActForCustodian(user, activeCustodianId);
}

export function useIsAdmin(): boolean {
  const { data } = useQuery({
    ...currentUserQueryOptions,
    select: (user) => user.isAdmin,
  });
  return data ?? false;
}

type CustodianScope = Pick<CurrentUser, 'allowedCustodianIds' | 'primaryCustodianId'> &
  Partial<Pick<CurrentUser, 'isAdmin' | 'viewsAllCustodians'>>;

type TemplateOwnership = Pick<PublicationTemplate, 'ownershipScope' | 'ownerUnitId'>;

export function canActForCustodian(user: CustodianScope | undefined, custodianId: number): boolean {
  return user !== undefined && (user.isAdmin === true || user.allowedCustodianIds.includes(custodianId));
}

export function canViewCustodian(user: CustodianScope | undefined, custodianId: number): boolean {
  return user?.viewsAllCustodians === true || canActForCustodian(user, custodianId);
}

export function canEditTemplate(
  user: (CustodianScope & Pick<CurrentUser, 'permissions'>) | undefined,
  template: TemplateOwnership | undefined,
): boolean {
  if (!user?.permissions.includes('catalog.write')) return false;
  if (!template) return true;
  const ownerId = template.ownershipScope === 'HQ_SHARED' ? HEADQUARTERS_ID : template.ownerUnitId;
  return ownerId !== null && canActForCustodian(user, ownerId);
}

export function getSelectableCustodianIds(user: CustodianScope | undefined): number[] {
  return CUSTODIANS.filter((c) => canViewCustodian(user, c.id)).map((c) => c.id);
}

export function getCounterpartCustodians(user: CustodianScope | undefined): CustodianRef[] {
  return CUSTODIANS.filter(
    (c) =>
      canViewCustodian(user, c.id) ||
      (c.parentId !== null && canViewCustodian(user, c.parentId)) ||
      getSubordinates(c.id).some((below) => canViewCustodian(user, below.id)),
  );
}

export function getAgentCustodians(user: CustodianScope | undefined): CustodianRef[] {
  const actable = CUSTODIANS.filter((c) => canActForCustodian(user, c.id));
  const managed = new Set(actable.flatMap((c) => [c, ...getUnitsBelow(c.id)]));
  return CUSTODIANS.filter((c) => managed.has(c) || canViewCustodian(user, c.id));
}

export function useViewableCustodians(): CustodianRef[] {
  const { data: user } = useCurrentUser();
  return CUSTODIANS.filter((c) => canViewCustodian(user, c.id));
}

export function useActionableCustodians(): CustodianRef[] {
  const { data: user } = useCurrentUser();
  return CUSTODIANS.filter((c) => canActForCustodian(user, c.id));
}

export function useDeclarableCustodians(): CustodianRef[] {
  const activeCustodianId = useActiveCustodianId();
  const { data: user } = useCurrentUser();
  return CUSTODIANS.filter(
    (c) =>
      canActForCustodian(user, c.id) &&
      (c.id === activeCustodianId || getUnitsBelow(activeCustodianId).includes(c)),
  );
}

export function useCounterpartCustodians(): CustodianRef[] {
  const { data: user } = useCurrentUser();
  return getCounterpartCustodians(user);
}

export function useAgentCustodians(): CustodianRef[] {
  const { data: user } = useCurrentUser();
  return getAgentCustodians(user);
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
