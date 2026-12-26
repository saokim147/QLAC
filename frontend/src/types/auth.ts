import type { Permission } from './permissions';

export interface CurrentUser {
  isAuthenticated: boolean;
  userId: string | null;
  username: string | null;
  displayName: string | null;
  email: string | null;
  roles: string[];
  primaryCustodianId: number | null;
  allowedCustodianIds: number[];
  viewsAllCustodians: boolean;
  isOnboarded: boolean;
  permissions: Permission[];
  isAdmin: boolean;
  accessTokenExpiresAt: string | null;
  refreshTokenExpiresAt: string | null;
  csrfToken: string | null;
}

export interface LogoutResponse {
  logoutUrl: string | null;
}
