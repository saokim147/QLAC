import { getCustodianShortLabel, HEADQUARTERS_ID } from '@/reference-data';
import type { AssignableRole, QlacRole, UserDetail, UserSummary } from '@/types/admin';
import { translate, type PlainMessageKey } from '@/i18n/translate';

export const ROLE_LABELS: Record<QlacRole, PlainMessageKey> = {
  admin: 'Quản trị',
  catalog_editor: 'Biên tập danh mục',
  custody_operator: 'Nghiệp vụ ấn chỉ',
};

export function getRoleLabel(role: string): string {
  return role in ROLE_LABELS ? translate(ROLE_LABELS[role as QlacRole]) : role;
}

export const NO_ROLE_LABEL: PlainMessageKey = 'Chưa gán vai trò';

export const NO_CUSTODIAN_LABEL: PlainMessageKey = 'Chưa gán đơn vị';

type AssignedUnits = Pick<UserDetail, 'allowedCustodianIds' | 'primaryCustodianId'>;

export function getAssignedCustodianId(user: AssignedUnits): number | null {
  return user.allowedCustodianIds.find((id) => id === user.primaryCustodianId) ?? user.allowedCustodianIds[0] ?? null;
}

export function describeCustodianScope(user: Pick<UserDetail, 'allowedCustodianIds' | 'isOnboarded' | 'roles'>): {
  view: string;
  act: string;
} {
  if (!user.isOnboarded) return { view: '—', act: '—' };
  const all = translate('Tất cả đơn vị');
  if (user.roles.includes('admin')) return { view: all, act: all };
  const own = user.allowedCustodianIds.map((id) => getCustodianShortLabel(id)).join(', ');
  return { view: user.allowedCustodianIds.includes(HEADQUARTERS_ID) ? all : own, act: own };
}

export const ASSIGNABLE_ROLES: readonly AssignableRole[] = ['catalog_editor', 'custody_operator'];

export function formatFullName(user: Pick<UserSummary, 'firstName' | 'lastName'>): string {
  return [user.firstName, user.lastName].filter(Boolean).join(' ') || '—';
}
