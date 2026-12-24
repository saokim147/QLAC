import type { AssignableRole, QlacRole, UserSummary } from '@/types/admin';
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

export const ASSIGNABLE_ROLES: readonly AssignableRole[] = ['catalog_editor', 'custody_operator'];

export function formatFullName(user: Pick<UserSummary, 'firstName' | 'lastName'>): string {
  return [user.firstName, user.lastName].filter(Boolean).join(' ') || '—';
}
