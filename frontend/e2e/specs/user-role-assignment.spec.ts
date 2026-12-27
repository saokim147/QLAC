import { expect, test } from '../fixtures';
import { ROLE_LABELS } from '../pages/admin-users.page';
import { deleteKeycloakUser, E2E_ADMIN_USERNAME, ensureE2eAdmin } from '../support/keycloak-admin';
import { HEADQUARTERS, VUNG_TAU } from '../support/reference';

test.describe('Admin assigns business roles and a unit to a self-registered user', () => {
  test.beforeAll(async () => {
    await ensureE2eAdmin();
  });

  test('a user registered through the UI starts without roles or a unit; an admin grants business roles (never admin) and a unit, which lets the user work on that unit only', async ({
    shell,
    adminUsersPage,
    page,
    runTag,
  }) => {
    const username = `e2e.role.${runTag.toLowerCase()}`;
    test.info().annotations.push({ type: 'registered-user', description: username });

    try {
      await shell.registerWithKeycloak(username);
      await expect(shell.pendingOnboardingRoles).toHaveText('Chưa gán vai trò');
      await expect(shell.pendingOnboardingCustodian).toHaveText('Chưa gán đơn vị');
      await shell.logout();

      await shell.loginWithKeycloak(E2E_ADMIN_USERNAME);
      await shell.navigateViaSidebar('admin-users');
      await adminUsersPage.search(username);
      await expect(adminUsersPage.userRow(username)).toBeVisible();
      await expect(adminUsersPage.userRowRoles(username)).toHaveText('Chưa gán vai trò');
      await expect(adminUsersPage.userRow(username)).toContainText('Chưa phân quyền');

      await adminUsersPage.openUser(username);
      await expect(adminUsersPage.roleEditor).toBeVisible();
      await expect(adminUsersPage.roleCheckbox('catalog_editor')).not.toBeChecked();
      await expect(adminUsersPage.roleCheckbox('custody_operator')).not.toBeChecked();
      await expect(adminUsersPage.roleCheckbox('admin')).toHaveCount(0);
      await expect(adminUsersPage.saveRolesButton).toBeDisabled();

      const saved = await adminUsersPage.assignRoles(['catalog_editor', 'custody_operator']);
      expect(saved.status()).toBe(204);
      await expect(page.getByText(`Đã cập nhật vai trò cho ${username}.`)).toBeVisible();
      await expect(adminUsersPage.saveRolesButton).toBeDisabled();
      await expect(adminUsersPage.userDetail).toContainText(ROLE_LABELS.catalog_editor);
      await expect(adminUsersPage.userDetail).toContainText(ROLE_LABELS.custody_operator);
      await expect(adminUsersPage.userDetail).not.toContainText(ROLE_LABELS.admin);
      await expect(adminUsersPage.userDetail).toContainText('Chưa phân quyền');

      expect((await adminUsersPage.assignUnit(VUNG_TAU.shortLabel)).status()).toBe(204);
      await expect(page.getByText(`Đã cập nhật đơn vị cho ${username}.`)).toBeVisible();
      await expect(adminUsersPage.userDetail).toContainText('Đã phân quyền');
      await expect(adminUsersPage.userDetail).toContainText(VUNG_TAU.shortLabel);
      await expect(adminUsersPage.userDetail).not.toContainText('Tất cả đơn vị');

      await adminUsersPage.closeSheet();
      const roles = adminUsersPage.userRowRoles(username);
      await expect(roles).toContainText(ROLE_LABELS.catalog_editor);
      await expect(roles).toContainText(ROLE_LABELS.custody_operator);
      await expect(roles).not.toContainText(ROLE_LABELS.admin);
      await expect(adminUsersPage.userRow(username)).toContainText('Đã phân quyền');

      const me = (await (await page.request.get('/api/v1/auth/me')).json()) as { data: { csrfToken: string } };
      const userId = await adminUsersPage.userIdOf(username);
      const forced = await page.request.put(`/api/v1/admin/users/${userId}/roles`, {
        data: { roles: ['admin'] },
        headers: { 'X-CSRF-TOKEN': me.data.csrfToken },
      });
      expect(forced.status()).toBe(400);

      await shell.logout();
      await shell.loginWithKeycloak(username, 'Qlac@1234');
      await expect(shell.pendingOnboardingCard).toBeHidden();
      await expect(shell.activeCustodianBadge).toHaveText(VUNG_TAU.shortLabel);
      await expect(shell.activeCustodianSelect).toHaveCount(0);
      expect((await page.request.get(`/api/v1/custody/custodians/${VUNG_TAU.id}/stock`)).status()).toBe(200);
      expect((await page.request.get(`/api/v1/custody/custodians/${HEADQUARTERS.id}/stock`)).status()).toBe(403);
    } finally {
      await deleteKeycloakUser(username);
    }
  });
});
