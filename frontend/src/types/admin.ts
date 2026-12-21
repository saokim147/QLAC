/** QLAC realm roles (mirrors QlacRoles on the server). */
export type QlacRole = 'admin' | 'catalog_editor' | 'custody_operator';

export interface UserSummary {
  id: string;
  username: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  enabled: boolean;
  roles: QlacRole[];
  primaryCustodianId: number | null;
  isOnboarded: boolean;
}

export interface UserDetail extends UserSummary {
  emailVerified: boolean;
  createdAt: string | null;
  allowedCustodianIds: number[];
  requiredActions: string[];
}

export interface UserListQuery {
  page: number;
  pageSize: number;
  search?: string;
  role?: QlacRole;
  enabled?: boolean;
}
