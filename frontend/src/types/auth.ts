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
  /** Holds the `admin` realm role: manages users and acts on every custodian. */
  isAdmin: boolean;
  accessTokenExpiresAt: string | null;
  refreshTokenExpiresAt: string | null;
  csrfToken: string | null;
}

export interface LogoutResponse {
  logoutUrl: string | null;
}
