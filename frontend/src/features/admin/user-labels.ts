import type { AssignableRole, QlacRole, UserSummary } from '@/types/admin';

export const ROLE_LABELS: Record<QlacRole, string> = {
  admin: 'Quản trị',
  catalog_editor: 'Biên tập danh mục',
  custody_operator: 'Nghiệp vụ ấn chỉ',
};

export const NO_ROLE_LABEL = 'Chưa gán vai trò';

export const ASSIGNABLE_ROLES: readonly AssignableRole[] = ['catalog_editor', 'custody_operator'];

export function formatFullName(user: Pick<UserSummary, 'firstName' | 'lastName'>): string {
  return [user.firstName, user.lastName].filter(Boolean).join(' ') || '—';
}
