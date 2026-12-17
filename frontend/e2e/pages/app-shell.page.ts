import { expect } from '@playwright/test';
import { BasePage } from './base.page';

export type ShellRoute = 'stock' | 'receipts' | 'allocations' | 'templates' | 'print-batches';

const ROUTE_LABELS: Record<ShellRoute, string> = {
  stock: 'Tồn kho đơn vị',
  receipts: 'Nhận ấn chỉ (Nhập kho)',
  allocations: 'Cấp phát & Xác nhận',
  templates: 'Mẫu ấn chỉ',
  'print-batches': 'Lô in ấn chỉ',
};

export class AppShellPage extends BasePage {
  // --- Locators ---
  readonly mainNav = this.page.getByRole('navigation', { name: 'Điều hướng chính' });
  readonly activeCustodianBadge = this.page.getByTestId('active-custodian-badge');
  readonly activeCustodianSelect = this.page.getByTestId('active-custodian-select');
  readonly authenticatedUser = this.page.getByTestId('authenticated-user');
  readonly logoutButton = this.page.getByTestId('logout-button');
  readonly pendingBadge = this.page.getByTestId('pending-confirm-badge');
  readonly ssoLoginLink = this.page.getByTestId('sso-login-link');
  readonly ssoRegisterLink = this.page.getByTestId('sso-register-link');
  /** Rows of the pending tab of the allocations screen; drives the sidebar badge parity check. */
  readonly pendingAllocationRows = this.page.getByTestId('allocation-level1-row');

  // --- Actions ---
  async gotoRoute(route: ShellRoute): Promise<void> {
    await this.page.goto(`/#/${route}`);
    await expect(this.mainNav).toBeVisible();
  }

  async loginWithKeycloak(username: string, password = 'Qlac@123'): Promise<void> {
    await this.page.goto('/');
    await expect(this.ssoLoginLink).toBeVisible();
    await this.ssoLoginLink.click();
    await this.page.locator('#username').fill(username);
    await this.page.locator('#password').fill(password);
    await this.page.locator('#kc-login').click();
    await expect(this.mainNav).toBeVisible();
    await expect(this.authenticatedUser).toContainText(username);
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

  async switchCustodian(label: string | RegExp): Promise<void> {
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
