import { expect } from '@playwright/test';
import { API_BASE, BasePage } from './base.page';

export type ShellRoute = 'stock' | 'receipts' | 'allocation-requests' | 'allocations' | 'recalls' | 'templates' | 'print-batches' | 'admin-users';

const ROUTE_LABELS: Record<ShellRoute, string> = {
  stock: 'Tồn kho đơn vị',
  receipts: 'Nhận ấn chỉ (Nhập kho)',
  'allocation-requests': 'Đề nghị cấp ấn chỉ',
  allocations: 'Cấp phát & Xác nhận',
  recalls: 'Thu hồi ấn chỉ',
  templates: 'Mẫu ấn chỉ',
  'print-batches': 'Lô in ấn chỉ',
  'admin-users': 'Người dùng',
};

export class AppShellPage extends BasePage {
  /**
   * Seeded system account (all custodians allowed) that business specs implicitly act
   * as when they jump straight to a route without logging in first; single-custodian
   * users cannot drive custodian switching. Auth specs log in explicitly.
   */
  readonly systemUser = 'qlac.system';
  // --- Locators ---
  readonly mainNav = this.page.getByRole('navigation', { name: 'Điều hướng chính' });
  readonly activeCustodianBadge = this.page.getByTestId('active-custodian-badge');
  readonly activeCustodianSelect = this.page.getByTestId('active-custodian-select');
  readonly authenticatedUser = this.page.getByTestId('authenticated-user');
  readonly logoutButton = this.page.getByTestId('logout-button');
  readonly pendingBadge = this.page.getByTestId('pending-confirm-badge');
  readonly pendingRequestBadge = this.page.getByTestId('pending-request-badge');
  readonly pendingRecallBadge = this.page.getByTestId('pending-recall-badge');
  readonly authSigninCard = this.page.getByTestId('auth-signin-card');
  readonly ssoLoginLink = this.page.getByTestId('sso-login-link');
  readonly ssoRegisterLink = this.page.getByTestId('sso-register-link');
  readonly authTabLogin = this.page.getByTestId('auth-tab-login');
  readonly authTabRegister = this.page.getByTestId('auth-tab-register');
  readonly loginForm = this.page.getByTestId('login-form');
  readonly loginUsernameInput = this.page.getByTestId('login-username-input');
  readonly loginPasswordInput = this.page.getByTestId('login-password-input');
  readonly loginSubmitButton = this.page.getByTestId('login-submit-button');
  readonly registerForm = this.page.getByTestId('register-form');
  readonly registerLastNameInput = this.page.getByTestId('register-lastname-input');
  readonly registerFirstNameInput = this.page.getByTestId('register-firstname-input');
  readonly registerUsernameInput = this.page.getByTestId('register-username-input');
  readonly registerEmailInput = this.page.getByTestId('register-email-input');
  readonly registerPasswordInput = this.page.getByTestId('register-password-input');
  readonly registerConfirmPasswordInput = this.page.getByTestId('register-confirm-password-input');
  readonly registerSubmitButton = this.page.getByTestId('register-submit-button');
  readonly pendingOnboardingCard = this.page.getByTestId('auth-pending-onboarding-card');
  readonly pendingOnboardingRoles = this.page.getByTestId('pending-onboarding-roles');
  /** Rows of the pending tab of the allocations screen; drives the sidebar badge parity check. */
  readonly pendingAllocationRows = this.page.getByTestId('allocation-level1-row');

  // --- Actions ---
  async gotoRoute(route: ShellRoute): Promise<void> {
    await this.page.goto(`/#/${route}`);
    if (await this.isAnonymous()) {
      await this.loginWithKeycloak(this.systemUser);
      await this.page.goto(`/#/${route}`);
    }
    await expect(this.mainNav).toBeVisible();
  }

  /**
   * Ensures the browser holds an authenticated session, logging in as the seeded
   * system account when anonymous. No-op when already signed in (auth specs).
   */
  async ensureSession(): Promise<void> {
    if (await this.isAnonymous()) {
      await this.loginWithKeycloak(this.systemUser);
    }
  }

  /**
   * Signs the browser in as the system account whatever the current session state —
   * used by teardowns: retiring templates needs a catalog editor, and a
   * test may end signed in as a custody-only user (or signed out).
   */
  async actAsSystem(): Promise<void> {
    if (await this.isAnonymous()) {
      await this.loginWithKeycloak(this.systemUser);
      return;
    }

    const body = await this.fetchMe();
    if (body?.data?.username !== this.systemUser) {
      await this.setActiveUser(this.systemUser);
    }
  }

  private async fetchMe(): Promise<{ data?: { isAuthenticated?: boolean; username?: string } } | null> {
    const me = await this.page.request.get(`${API_BASE}/auth/me`);
    if (!me.ok()) return null;
    return (await me.json().catch(() => null)) as { data?: { isAuthenticated?: boolean; username?: string } } | null;
  }

  private async isAnonymous(): Promise<boolean> {
    const body = await this.fetchMe();
    return body?.data?.isAuthenticated !== true;
  }

  async loginWithKeycloak(username: string, password = 'Qlac@123'): Promise<void> {
    // A fixture may already have signed in (see `api`); drop app and Keycloak sessions first.
    await this.page.context().clearCookies();
    await this.page.goto('/');
    await expect(this.ssoLoginLink).toBeVisible();
    await this.ssoLoginLink.click();
    await expect(this.loginForm).toBeVisible();
    await this.loginUsernameInput.fill(username);
    await this.loginPasswordInput.fill(password);
    await this.loginSubmitButton.click();
    await expect(this.mainNav).toBeVisible();
    await expect(this.authenticatedUser).toContainText(username);
  }

  /**
   * Self-registers `username` through the SSO register link and the Keycloakify register page;
   * the new account lands on the pending-onboarding card.
   */
  async registerWithKeycloak(username: string, password = 'Qlac@1234'): Promise<void> {
    await this.page.goto('/');
    await expect(this.ssoRegisterLink).toBeVisible();
    await this.ssoRegisterLink.click();
    await expect(this.registerForm).toBeVisible();
    await this.registerLastNameInput.fill('User');
    await this.registerFirstNameInput.fill('E2E');
    await this.registerUsernameInput.fill(username);
    await this.registerEmailInput.fill(`${username}@qlac.local`);
    await this.registerPasswordInput.fill(password);
    await this.registerConfirmPasswordInput.fill(password);
    await this.registerSubmitButton.click();
    await expect(this.pendingOnboardingCard).toBeVisible();
    await expect(this.pendingOnboardingCard).toContainText(username);
  }

  async logout(): Promise<void> {
    await this.logoutButton.click();
    await expect(this.ssoLoginLink).toBeVisible();
  }

  /**
   * Switches the active Keycloak session to `username`: signs out, signs back in with the
   * default test password, and returns to the current hash route so the caller's page
   * context (stock, allocations, ...) stays valid after the switch.
   */
  async setActiveUser(username: string): Promise<void> {
    const returnUrl = this.page.url();
    await this.logout();
    await this.loginWithKeycloak(username);
    await this.page.goto(returnUrl);
    await expect(this.mainNav).toBeVisible();
  }

  async navigateViaSidebar(route: ShellRoute): Promise<void> {
    await this.mainNav.getByRole('link', { name: ROUTE_LABELS[route] }).click();
  }

  /**
   * Multi-custodian users pick from the select; single-custodian users see a fixed
   * badge instead — there the scope must already match `label` or the step fails.
   */
  async switchCustodian(label: string | RegExp): Promise<void> {
    const badgeFirst = await this.activeCustodianBadge
      .waitFor({ state: 'visible', timeout: 5000 })
      .then(() => true)
      .catch(() => false);
    if (badgeFirst) {
      await expect(this.activeCustodianBadge).toContainText(label);
      return;
    }

    await this.selectOption(this.activeCustodianSelect, label);
  }

  /**
   * The sidebar badge must equal the number of rows in the "Chờ đơn vị tôi xác nhận" tab
   * (hidden when empty). Call while that tab is showing and its own allocation has rendered.
   */
  async expectPendingBadgeMatchesRows(): Promise<void> {
    const rows = await this.pendingAllocationRows.count();
    if (rows === 0) await expect(this.pendingBadge).toBeHidden();
    else await expect(this.pendingBadge).toHaveText(String(rows));
  }
}
