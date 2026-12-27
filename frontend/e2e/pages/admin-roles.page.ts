import { expect, type Locator, type Response } from '@playwright/test';
import { BasePage } from './base.page';

export class AdminRolesPage extends BasePage {
  readonly deleteCancelButton = this.page.getByRole('alertdialog').getByRole('button', { name: 'Hủy' });
  readonly heading = this.page.getByRole('heading', { name: 'Vai trò & Quyền' });
  readonly addButton = this.page.getByRole('button', { name: 'Thêm vai trò' });
  readonly historyRows = this.page.getByTestId('access-change-row');

  grant(role: string, permission: string): Locator {
    return this.page.getByTestId(`grant-${role}-${permission}`);
  }

  roleHeader(role: string): Locator {
    return this.page.getByRole('columnheader').filter({ hasText: role });
  }

  async createRole(name: string, label: string, reaches: Record<string, string>): Promise<Response> {
    await this.addButton.click();
    await this.dialog.getByLabel('Mã vai trò').fill(name);
    await this.dialog.getByLabel('Tên vai trò').fill(label);
    await this.setReaches(reaches);
    return this.saveRole('POST');
  }

  async editRole(name: string, reaches: Record<string, string>): Promise<Response> {
    await this.page.getByRole('button', { name: `Sửa vai trò ${name}` }).click();
    await expect(this.dialog.getByLabel('Mã vai trò')).toHaveValue(name);
    await this.setReaches(reaches);
    return this.saveRole('PUT');
  }

  async deleteRole(name: string): Promise<Response> {
    await this.page.getByRole('button', { name: `Xóa vai trò ${name}` }).click();
    return this.waitForApi('DELETE', `/roles/${name}`, () =>
      this.page.getByRole('alertdialog').getByRole('button', { name: 'Xóa vai trò' }).click(),
    );
  }

  private async setReaches(reaches: Record<string, string>): Promise<void> {
    for (const [permission, reach] of Object.entries(reaches)) {
      await this.selectOption(this.dialog.getByLabel(permission), reach);
    }
  }

  private saveRole(method: 'POST' | 'PUT'): Promise<Response> {
    return this.waitForApi(method, '/admin/roles', () =>
      this.dialog.getByRole('button', { name: 'Lưu vai trò' }).click(),
    );
  }
}
