import type { QlacRole, UserSummary } from '@/types/admin';

export const ROLE_LABELS: Record<QlacRole, string> = {
  admin: 'Quản trị',
  catalog_editor: 'Biên tập danh mục',
  custody_operator: 'Nghiệp vụ ấn chỉ',
};

export function formatFullName(user: Pick<UserSummary, 'firstName' | 'lastName'>): string {
  return [user.firstName, user.lastName].filter(Boolean).join(' ') || '—';
}
