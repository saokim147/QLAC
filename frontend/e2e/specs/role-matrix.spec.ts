import { expect, test } from '../fixtures';
import { deleteKeycloakUser, E2E_ADMIN_USERNAME, ensureE2eAdmin } from '../support/keycloak-admin';
import { ALL_UNIT_IDS, HEADQUARTERS, VUNG_TAU } from '../support/reference';

test.describe('Admin edits the role matrix', () => {
  test.beforeAll(async () => {
    await ensureE2eAdmin();
  });

  test('an admin creates a role, gives it to a user, changes what it may do, and deletes it once nobody holds it', async ({
    shell,
    adminUsersPage,
    adminRolesPage,
    page,
    runTag,
  }) => {
    test.setTimeout(90_000);
    const suffix = runTag.toLowerCase();
    const username = `e2e.clerk.${suffix}`;
    const role = `clerk_${suffix}`;
    const label = `Thủ kho ${suffix}`;

    try {
      await shell.registerWithKeycloak(username);
      await shell.logout();
      await shell.loginWithKeycloak(E2E_ADMIN_USERNAME);
      await shell.navigateViaSidebar('admin-roles');
      await expect(adminRolesPage.heading).toBeVisible();
      await expect(adminRolesPage.grant('catalog_editor', 'catalog.write')).toHaveText('Đơn vị mình');
      await expect(adminRolesPage.grant('custody_operator', 'agents.manage')).toHaveText('Đơn vị mình và cấp dưới');
      await expect(adminRolesPage.grant('catalog_editor', 'stock.receive')).toHaveText('—');

      expect((await adminRolesPage.createRole(role, label, { 'Nhập kho': 'Đơn vị mình' })).status()).toBe(201);
      await expect(adminRolesPage.grant(role, 'stock.receive')).toHaveText('Đơn vị mình');
      await expect(adminRolesPage.historyRows.first()).toContainText(role);
      await expect(adminRolesPage.historyRows.first()).toContainText(E2E_ADMIN_USERNAME);

      await shell.navigateViaSidebar('admin-users');
      await adminUsersPage.search(username);
      await adminUsersPage.openUser(username);
      expect((await adminUsersPage.assignUnit(VUNG_TAU.shortLabel)).status()).toBe(204);
      await adminUsersPage.roleCheckbox(role).check();
      expect((await adminUsersPage.saveRoles()).status()).toBe(204);
      await expect(adminUsersPage.userDetail).toContainText(label);
      await adminUsersPage.closeSheet();

      await shell.navigateViaSidebar('admin-roles');
      const edited = await adminRolesPage.editRole(role, {
        'Nhập kho': 'Không có quyền',
        'Lập đề nghị cấp': 'Đơn vị mình',
        'Xem kho ngoài đơn vị mình': 'Tất cả đơn vị',
      });
      expect(edited.status()).toBe(204);
      await expect(adminRolesPage.grant(role, 'stock.request')).toHaveText('Đơn vị mình');
      await expect(adminRolesPage.grant(role, 'stock.receive')).toHaveText('—');

      expect((await adminRolesPage.deleteRole(role)).status()).toBe(409);
      await expect(adminRolesPage.apiErrorBanner).toContainText('Vai trò vẫn còn người dùng');
      await page.getByRole('alertdialog').getByRole('button', { name: 'Hủy' }).click();

      await shell.logout();
      await shell.loginWithKeycloak(username, 'Qlac@1234');
      const me = (await (await page.request.get('/api/v1/auth/me')).json()) as {
        data: { permissions: Record<string, number[]> };
      };
      expect(me.data.permissions).toEqual({ 'stock.view': ALL_UNIT_IDS, 'stock.request': [VUNG_TAU.id] });
      expect((await page.request.get(`/api/v1/custody/custodians/${HEADQUARTERS.id}/stock`)).status()).toBe(200);
      await expect(shell.activeCustodianSelect).toBeVisible();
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
