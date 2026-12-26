import type { PermissionGrant, UnitsByPermission } from './permissions';

export interface RoleDetails {
  label: string;
  permissions: PermissionGrant[];
}

export interface NewRole extends RoleDetails {
  name: string;
}

export interface Role extends NewRole {
  version: number;
}

export type AccessChangeKind = 'ROLE_CREATED' | 'ROLE_UPDATED' | 'ROLE_DELETED' | 'USER_ROLES_SET';

export interface AccessChange {
  id: number;
  kind: AccessChangeKind;
  subject: string;
  changedBy: string;
  changedAt: string;
  labelBefore: string | null;
  labelAfter: string | null;
  entriesBefore: string[];
  entriesAfter: string[];
}

export interface UserSummary {
  id: string;
  username: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  enabled: boolean;
  roles: string[];
  primaryCustodianId: number | null;
  isOnboarded: boolean;
}

export interface UserDetail extends UserSummary {
  emailVerified: boolean;
  createdAt: string | null;
  allowedCustodianIds: number[];
  viewableCustodianIds: number[];
  permissions: UnitsByPermission;
  requiredActions: string[];
}

export interface UserListQuery {
  page: number;
  pageSize: number;
  search?: string;
  role?: string;
  enabled?: boolean;
}
