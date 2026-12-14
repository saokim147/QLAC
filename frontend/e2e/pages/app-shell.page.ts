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
  async gotoRoute(route: ShellRoute): Promise<void> {
    await this.page.goto(`/#/${route}`);
    await expect(this.page.getByRole('navigation', { name: 'Điều hướng chính' })).toBeVisible();
  }

  async navigateViaSidebar(route: ShellRoute): Promise<void> {
    await this.page
      .getByRole('navigation', { name: 'Điều hướng chính' })
      .getByRole('link', { name: ROUTE_LABELS[route] })
      .click();
  }

  async switchCustodian(label: string | RegExp): Promise<void> {
    const trigger = this.page.getByTestId('active-custodian-select');
    await this.selectOption(trigger, label);
  }

  async setActiveUser(username: string): Promise<void> {
    const input = this.page.getByTestId('active-user-input');
    await input.fill(username);
  }

  async setRoleMode(mode: 'entry' | 'leadership'): Promise<void> {
    await this.roleModeToggle(mode).click();
  }

  roleModeToggle(mode: 'entry' | 'leadership'): Locator {
    const label = mode === 'entry' ? 'Nhập liệu' : 'Lãnh đạo / Xem báo cáo';
    return this.page.getByRole('button', { name: label });
  }

  pendingBadge(): Locator {
    return this.page.getByTestId('pending-confirm-badge');
  }

  /**
   * The sidebar badge must equal the number of rows in the "Chờ đơn vị tôi xác nhận" tab
   * (hidden when empty). Call while that tab is showing and its own allocation has rendered.
   */
  async expectPendingBadgeMatchesRows(): Promise<void> {
    const rows = await this.page.getByTestId('allocation-level1-row').count();
    if (rows === 0) await expect(this.pendingBadge()).toBeHidden();
    else await expect(this.pendingBadge()).toHaveText(String(rows));
  }

  activeCustodianTrigger(): Locator {
    return this.page.getByTestId('active-custodian-select');
  }

  activeUserInput(): Locator {
    return this.page.getByTestId('active-user-input');
  }
}
