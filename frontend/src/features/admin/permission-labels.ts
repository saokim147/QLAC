import { translate, translateIfKnown, type PlainMessageKey } from '@/i18n/translate';
import { PERMISSIONS, type Permission } from '@/types/permissions';

export const PERMISSION_LABELS: Record<Permission, PlainMessageKey> = {
  'catalog.write': 'Sửa mẫu ấn chỉ và lô in',
  'stock.receive': 'Nhập kho',
  'stock.request': 'Lập đề nghị cấp',
  'stock.allocate': 'Duyệt đề nghị và cấp phát',
  'stock.confirm': 'Xác nhận nhận ấn chỉ',
  'stock.recall': 'Thu hồi và trả ấn chỉ',
  'sales.declare': 'Khai báo phát sinh',
  'agents.manage': 'Quản lý đại lý và hợp đồng',
  'agent_stock.transfer': 'Giao và nhận lại ấn chỉ của đại lý',
};

export function getPermissionLabel(permission: string): string {
  const known = PERMISSIONS.find((p) => p === permission);
  return known ? translate(PERMISSION_LABELS[known]) : translateIfKnown(permission);
}
