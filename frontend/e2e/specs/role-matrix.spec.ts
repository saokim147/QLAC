import { expect, test } from '../fixtures';
import { deleteKeycloakUser, E2E_ADMIN_USERNAME, ensureE2eAdmin } from '../support/keycloak-admin';

test.describe('Admin edits the role matrix', () => {
  test.beforeAll(async () => {
    await ensureE2eAdmin();
  });

  test('an admin creates a role, gives it to a user, changes what it may do, and deletes it once nobody holds it', async ({
    shell,
    adminUsersPage,
    adminRolesPage,
    page,
  }) => {
    test.setTimeout(90_000);
    const suffix = Date.now().toString(36).slice(-6);
    const username = `e2e.clerk.${suffix}`;
    const role = `clerk_${suffix}`;
    const label = `Thủ kho ${suffix}`;

    try {
      await shell.registerWithKeycloak(username);
      await shell.logout();
      await shell.loginWithKeycloak(E2E_ADMIN_USERNAME);
      await shell.navigateViaSidebar('admin-roles');
      await expect(adminRolesPage.heading).toBeVisible();
      await expect(adminRolesPage.grant('catalog_editor', 'catalog.write')).toBeVisible();
      await expect(adminRolesPage.grant('catalog_editor', 'stock.receive')).toHaveCount(0);

      expect((await adminRolesPage.createRole(role, label, ['Nhập kho'])).status()).toBe(201);
      await expect(adminRolesPage.grant(role, 'stock.receive')).toBeVisible();
      await expect(adminRolesPage.historyRows.first()).toContainText(role);
      await expect(adminRolesPage.historyRows.first()).toContainText(E2E_ADMIN_USERNAME);

      await shell.navigateViaSidebar('admin-users');
      await adminUsersPage.search(username);
      await adminUsersPage.openUser(username);
      expect((await adminUsersPage.assignUnit('BM Vũng Tàu (#4)')).status()).toBe(204);
      await adminUsersPage.roleCheckbox(role).check();
      expect((await adminUsersPage.saveRoles()).status()).toBe(204);
      await expect(adminUsersPage.userDetail).toContainText(label);
      await adminUsersPage.closeSheet();

      await shell.navigateViaSidebar('admin-roles');
      const edited = await adminRolesPage.editRole(role, async () => {
        await adminRolesPage.dialog.getByLabel('Nhập kho').uncheck();
        await adminRolesPage.dialog.getByLabel('Lập đề nghị cấp').check();
      });
      expect(edited.status()).toBe(204);
      await expect(adminRolesPage.grant(role, 'stock.request')).toBeVisible();
      await expect(adminRolesPage.grant(role, 'stock.receive')).toHaveCount(0);

      expect((await adminRolesPage.deleteRole(role)).status()).toBe(409);
      await expect(adminRolesPage.apiErrorBanner).toContainText('Vai trò vẫn còn người dùng');
      await page.getByRole('alertdialog').getByRole('button', { name: 'Hủy' }).click();

      await shell.logout();
      await shell.loginWithKeycloak(username, 'Qlac@1234');
      const me = (await (await page.request.get('/api/v1/auth/me')).json()) as { data: { permissions: string[] } };
      expect(me.data.permissions).toEqual(['stock.request']);
      await expect(shell.mainNav.getByRole('link', { name: 'Vai trò & Quyền' })).toHaveCount(0);
      expect((await page.request.get('/api/v1/admin/roles')).status()).toBe(403);
    } finally {
      await deleteKeycloakUser(username);
    }

    await shell.logout();
    await shell.loginWithKeycloak(E2E_ADMIN_USERNAME);
    await shell.gotoRoute('admin-roles');
    expect((await adminRolesPage.deleteRole(role)).status()).toBe(204);
    await expect(adminRolesPage.roleHeader(role)).toHaveCount(0);
    await expect(adminRolesPage.historyRows.first()).toContainText('Xóa vai trò');
  });
});
