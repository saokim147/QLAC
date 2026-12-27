import { expect, type Locator } from '@playwright/test';
import type { Response } from '@playwright/test';
import { API_BASE, BasePage } from './base.page';

export const ROLE_LABELS = {
  admin: 'Quản trị',
  catalog_editor: 'Biên tập danh mục',
  custody_operator: 'Nghiệp vụ ấn chỉ',
} as const;

export type AssignableRole = 'catalog_editor' | 'custody_operator';

export class AdminUsersPage extends BasePage {
  rolesUpdatedToast(username: string): Locator {
    return this.page.getByText(`Đã cập nhật vai trò cho ${username}.`);
  }

  unitUpdatedToast(username: string): Locator {
    return this.page.getByText(`Đã cập nhật đơn vị cho ${username}.`);
  }

  readonly heading = this.page.getByRole('heading', { name: 'Quản lý người dùng' });
  readonly searchInput = this.page.getByLabel('Tìm người dùng');
  readonly userDetail = this.page.getByTestId('user-detail');
  readonly roleEditor = this.page.getByTestId('user-role-editor');
  readonly unitSelect = this.page.getByLabel('Đơn vị của người dùng');
  readonly saveUnitButton = this.page.getByTestId('save-user-custodian-button');
  readonly saveRolesButton = this.page.getByTestId('save-user-roles-button');

  userRow(username: string): Locator {
    return this.page
      .getByTestId('user-row')
      .filter({ has: this.page.getByRole('cell', { name: username, exact: true }) });
  }

  userRowRoles(username: string): Locator {
    return this.userRow(username).getByTestId('user-row-roles');
  }

  roleCheckbox(role: string): Locator {
    return this.page.getByTestId(`role-checkbox-${role}`);
  }

  async search(term: string): Promise<void> {
    await expect(this.heading).toBeVisible();
    await this.searchInput.fill(term);
  }

  async openUser(username: string): Promise<void> {
    await this.userRow(username).click();
    await expect(this.dialog).toBeVisible();
    await expect(this.userDetail).toContainText(username);
  }

  async assignRoles(roles: AssignableRole[]): Promise<Response> {
    for (const role of ['catalog_editor', 'custody_operator'] as const) {
      await this.roleCheckbox(role).setChecked(roles.includes(role));
    }
    return this.saveRoles();
  }

  saveRoles(): Promise<Response> {
    return this.waitForApi('PUT', '/roles', () => this.saveRolesButton.click());
  }

  async assignUnit(label: string): Promise<Response> {
    await this.selectOption(this.unitSelect, label);
    return this.waitForApi('PUT', '/custodian', () => this.saveUnitButton.click());
  }

  async userIdOf(username: string): Promise<string> {
    const res = await this.page.request.get(`${API_BASE}/admin/users`, { params: { search: username } });
    expect(res.ok(), 'list users').toBe(true);
    const body = (await res.json()) as { data: { items: { id: string; username: string }[] } };
    const user = body.data.items.find((u) => u.username === username);
    if (!user) throw new Error(`User ${username} not found in the admin list.`);
    return user.id;
  }

  async closeSheet(): Promise<void> {
    await this.page.keyboard.press('Escape');
    await expect(this.dialog).toBeHidden();
  }
}
