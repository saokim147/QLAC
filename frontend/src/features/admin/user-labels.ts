import { getCustodianShortLabel, HEADQUARTERS_ID } from '@/reference-data';
import type { Role, UserDetail, UserSummary } from '@/types/admin';
import { translate, translateIfKnown, type PlainMessageKey } from '@/i18n/translate';

const BUILT_IN_ROLE_LABELS: Partial<Record<string, PlainMessageKey>> = {
  admin: 'Quản trị',
  catalog_editor: 'Biên tập danh mục',
  custody_operator: 'Nghiệp vụ ấn chỉ',
};

export function getRoleLabel(name: string, roles: readonly Role[] = []): string {
  const label = roles.find((role) => role.name === name)?.label ?? BUILT_IN_ROLE_LABELS[name] ?? name;
  return translateIfKnown(label);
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

export function formatFullName(user: Pick<UserSummary, 'firstName' | 'lastName'>): string {
  return [user.firstName, user.lastName].filter(Boolean).join(' ') || '—';
}
