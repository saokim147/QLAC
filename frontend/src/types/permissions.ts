export const PERMISSIONS = [
  'catalog.write',
  'stock.view',
  'stock.receive',
  'stock.request',
  'stock.allocate',
  'stock.confirm',
  'stock.recall',
  'sales.declare',
  'agents.manage',
  'agent_stock.transfer',
  'loss.report',
  'loss.approve',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const REACHES = ['OWN', 'BELOW', 'ALL'] as const;

export type Reach = (typeof REACHES)[number];

export interface PermissionGrant {
  permission: Permission;
  reach: Reach;
}

export type UnitsByPermission = Partial<Record<Permission, number[]>>;
