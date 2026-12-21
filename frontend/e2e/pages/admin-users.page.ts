import { expect, type Locator } from '@playwright/test';
import type { Response } from '@playwright/test';
import { API_BASE, BasePage } from './base.page';

/** Role labels as the UI renders them (mirrors ROLE_LABELS in features/admin/user-labels.ts). */
export const ROLE_LABELS = {
  admin: 'Quản trị',
  catalog_editor: 'Biên tập danh mục',
  custody_operator: 'Nghiệp vụ ấn chỉ',
} as const;

export type AssignableRole = 'catalog_editor' | 'custody_operator';

export class AdminUsersPage extends BasePage {
  // --- Locators ---
  readonly heading = this.page.getByRole('heading', { name: 'Quản lý người dùng' });
  readonly searchInput = this.page.getByLabel('Tìm người dùng');
  readonly userDetail = this.page.getByTestId('user-detail');
  readonly roleEditor = this.page.getByTestId('user-role-editor');
  readonly saveRolesButton = this.page.getByTestId('save-user-roles-button');

  // --- Parameterized locators ---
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

  // --- Actions ---
  async search(term: string): Promise<void> {
    await expect(this.heading).toBeVisible();
    await this.searchInput.fill(term);
  }

  async openUser(username: string): Promise<void> {
    await this.userRow(username).click();
    await expect(this.dialog).toBeVisible();
    await expect(this.userDetail).toContainText(username);
  }

  /** Ticks exactly `roles` in the open sheet and saves; returns the PUT response. */
  async assignRoles(roles: AssignableRole[]): Promise<Response> {
    for (const role of ['catalog_editor', 'custody_operator'] as const) {
      await this.roleCheckbox(role).setChecked(roles.includes(role));
    }
    return this.waitForApi('PUT', '/roles', () => this.saveRolesButton.click());
  }

  /** Keycloak ID of `username`, read through the admin list API with the current session. */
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
