export interface CurrentUser {
  isAuthenticated: boolean;
  userId: string | null;
  username: string | null;
  displayName: string | null;
  email: string | null;
  roles: string[];
  primaryCustodianId: number | null;
  allowedCustodianIds: number[];
  isOnboarded: boolean;
  canEditCatalog: boolean;
  canOperateCustody: boolean;
  accessTokenExpiresAt: string | null;
  refreshTokenExpiresAt: string | null;
  csrfToken: string | null;
}

export interface LoginRequest {
  username: string;
  password: string;
}

export interface RegisterRequest {
  firstName: string;
  lastName: string;
  email: string;
  username: string;
  password: string;
  confirmPassword: string;
}

export interface LogoutResponse {
  logoutUrl: string | null;
}

export const ANONYMOUS_USER: CurrentUser = {
  isAuthenticated: false,
  userId: null,
  username: null,
  displayName: null,
  email: null,
  roles: [],
  primaryCustodianId: null,
  allowedCustodianIds: [],
  isOnboarded: false,
  canEditCatalog: false,
  canOperateCustody: false,
  accessTokenExpiresAt: null,
  refreshTokenExpiresAt: null,
  csrfToken: null,
};
