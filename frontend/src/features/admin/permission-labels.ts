import { translate, type PlainMessageKey } from '@/i18n/translate';
import { PERMISSIONS, REACHES, type Permission, type Reach } from '@/types/permissions';

export const PERMISSION_LABELS: Record<Permission, PlainMessageKey> = {
  'catalog.write': 'Sửa mẫu ấn chỉ và lô in',
  'stock.view': 'Xem kho ngoài đơn vị mình',
  'stock.receive': 'Nhập kho',
  'stock.request': 'Lập đề nghị cấp',
  'stock.allocate': 'Duyệt đề nghị và cấp phát',
  'stock.confirm': 'Xác nhận nhận',
  'stock.recall': 'Thu hồi và trả ấn chỉ',
  'loss.report': 'Báo mất, hỏng ấn chỉ',
  'loss.approve': 'Duyệt phiếu mất, hỏng',
  'sales.declare': 'Khai báo phát sinh',
  'agents.manage': 'Quản lý đại lý và hợp đồng',
  'agent_stock.transfer': 'Giao và nhận lại ấn chỉ của đại lý',
};

export const REACH_LABELS: Record<Reach, PlainMessageKey> = {
  OWN: 'Đơn vị mình',
  BELOW: 'Đơn vị mình và cấp dưới',
  ALL: 'Tất cả đơn vị',
};

export function getPermissionLabel(permission: string): string {
  const known = PERMISSIONS.find((p) => p === permission);
  return known ? translate(PERMISSION_LABELS[known]) : permission;
}

export function describeRecordedGrant(entry: string): string {
  const [permission, recordedReach] = entry.split(':');
  const reach = REACHES.find((r) => r === recordedReach);
  const label = getPermissionLabel(permission);
  return reach ? `${label} (${translate(REACH_LABELS[reach])})` : label;
}

export function allowsReach(permission: Permission, reach: string): boolean {
  if (permission === 'stock.view') return reach !== 'OWN';
  if (permission === 'loss.report') return reach !== 'BELOW' && reach !== 'ALL';
  return true;
}
