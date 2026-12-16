import { expect, type Locator } from '@playwright/test';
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
  readonly activeCustodianSelect = this.page.getByTestId('active-custodian-select');
  readonly activeUserInput = this.page.getByTestId('active-user-input');
  readonly pendingBadge = this.page.getByTestId('pending-confirm-badge');
  readonly entryModeToggle = this.page.getByRole('button', { name: 'Nhập liệu' });
  readonly leadershipModeToggle = this.page.getByRole('button', { name: 'Lãnh đạo / Xem báo cáo' });
  /** Rows of the pending tab of the allocations screen; drives the sidebar badge parity check. */
  readonly pendingAllocationRows = this.page.getByTestId('allocation-level1-row');

  // --- Parameterized locators ---
  roleModeToggle(mode: 'entry' | 'leadership'): Locator {
    return mode === 'entry' ? this.entryModeToggle : this.leadershipModeToggle;
  }

  // --- Actions ---
  async gotoRoute(route: ShellRoute): Promise<void> {
    await this.page.goto(`/#/${route}`);
    await expect(this.mainNav).toBeVisible();
  }

  async navigateViaSidebar(route: ShellRoute): Promise<void> {
    await this.mainNav.getByRole('link', { name: ROUTE_LABELS[route] }).click();
  }

  async switchCustodian(label: string | RegExp): Promise<void> {
    await this.selectOption(this.activeCustodianSelect, label);
  }

  async setActiveUser(username: string): Promise<void> {
    await this.activeUserInput.fill(username);
  }

  async setRoleMode(mode: 'entry' | 'leadership'): Promise<void> {
    await this.roleModeToggle(mode).click();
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