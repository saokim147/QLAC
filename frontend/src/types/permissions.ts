export const PERMISSIONS = [
  'catalog.write',
  'stock.receive',
  'stock.request',
  'stock.allocate',
  'stock.confirm',
  'stock.recall',
  'sales.declare',
  'agents.manage',
  'agent_stock.transfer',
] as const;

export type Permission = (typeof PERMISSIONS)[number];
