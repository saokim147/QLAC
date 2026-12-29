import { expect } from '@playwright/test';
import { API_BASE, BasePage } from './base.page';

export type ShellRoute = 'stock' | 'receipts' | 'allocation-requests' | 'allocations' | 'recalls' | 'loss-reports' | 'agent-transfers' | 'temporary-declarations' | 'usage-report' | 'agents' | 'templates' | 'print-batches' | 'admin-users' | 'admin-roles';

const ROUTE_LABELS: Record<ShellRoute, string | RegExp> = {
  stock: 'Tồn kho',
  receipts: 'Nhập kho',
  'allocation-requests': /Đề nghị cấp|Duyệt đề nghị/,
  allocations: 'Cấp phát',
  recalls: 'Thu hồi',
  'agent-transfers': 'Giao đại lý',
  'loss-reports': 'Mất, hỏng',
  'temporary-declarations': 'Khai báo phát sinh',
  'usage-report': 'Tình hình sử dụng',
  agents: 'Đại lý & Hợp đồng',
  templates: 'Mẫu ấn chỉ',
  'print-batches': 'Lô in',
  'admin-users': 'Người dùng',
  'admin-roles': 'Vai trò & Quyền',
};

export class AppShellPage extends BasePage {
  readonly systemUser = 'qlac.system';
  readonly mainNav = this.page.getByRole('navigation', { name: 'Điều hướng chính' });
  readonly requestsLink = this.mainNav.getByRole('link', { name: 'Đề nghị cấp' });
  readonly reviewRequestsLink = this.mainNav.getByRole('link', { name: 'Duyệt đề nghị' });
  readonly adminRolesLink = this.mainNav.getByRole('link', { name: 'Vai trò & Quyền' });
  readonly sidebarToggle = this.page.getByTestId('sidebar-toggle');
  readonly themeSwitch = this.page.getByTestId('theme-switch');
  readonly documentRoot = this.page.locator('html');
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
  readonly pendingOnboardingCustodian = this.page.getByTestId('pending-onboarding-custodian');
  readonly pendingAllocationRows = this.page.getByTestId('allocation-level1-row');

  async gotoRoute(route: ShellRoute): Promise<void> {
    await this.page.goto(`/#/${route}`);
    if (await this.isAnonymous()) {
      await this.loginWithKeycloak(this.systemUser);
      await this.page.goto(`/#/${route}`);
    }
    await expect(this.mainNav).toBeVisible();
  }

  async ensureSession(): Promise<void> {
    if (await this.isAnonymous()) {
      await this.loginWithKeycloak(this.systemUser);
    }
  }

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

  async switchCustodian(label: string | RegExp): Promise<void> {
    await expect(this.activeCustodianBadge.or(this.activeCustodianSelect)).toBeVisible();
    if (await this.activeCustodianBadge.isVisible()) {
      await expect(this.activeCustodianBadge).toContainText(label);
      return;
    }

    await this.selectOption(this.activeCustodianSelect, label);
  }

  async expectPendingBadgeMatchesRows(): Promise<void> {
    const rows = await this.pendingAllocationRows.count();
    if (rows === 0) await expect(this.pendingBadge).toBeHidden();
    else await expect(this.pendingBadge).toHaveText(String(rows));
  }
}
