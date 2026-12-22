import { expect, test } from '../fixtures';
import { ROLE_LABELS } from '../pages/admin-users.page';
import { deleteKeycloakUser, E2E_ADMIN_USERNAME, ensureE2eAdmin } from '../support/keycloak-admin';

test.describe('Admin assigns business roles to a self-registered user', () => {
  test.beforeAll(async () => {
    await ensureE2eAdmin();
  });

  test('a user registered through the UI starts without roles; an admin grants business roles (never admin), which alone lets the user work on every custodian', async ({
    shell,
    adminUsersPage,
    page,
  }) => {
    const username = `e2e.role.${Date.now().toString(36).slice(-6)}`;
    test.info().annotations.push({ type: 'registered-user', description: username });

    try {
      // 1. Self-register through the Keycloakify register page: no role is assigned yet.
      await shell.registerWithKeycloak(username);
      await expect(shell.pendingOnboardingRoles).toHaveText('Chưa gán vai trò');
      await shell.logout();

      // 2. The admin finds the new user in user administration, still without roles.
      await shell.loginWithKeycloak(E2E_ADMIN_USERNAME);
      await shell.navigateViaSidebar('admin-users');
      await adminUsersPage.search(username);
      await expect(adminUsersPage.userRow(username)).toBeVisible();
      await expect(adminUsersPage.userRowRoles(username)).toHaveText('Chưa gán vai trò');
      await expect(adminUsersPage.userRow(username)).toContainText('Chưa phân quyền');

      // 3. Only business roles are offered; admin cannot be granted from the UI.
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
      // A role alone onboards the user, on every custodian.
      await expect(adminUsersPage.userDetail).toContainText('Đã phân quyền');
      await expect(adminUsersPage.userDetail).toContainText('Tất cả đơn vị');

      // 4. The list reflects the new roles.
      await adminUsersPage.closeSheet();
      const roles = adminUsersPage.userRowRoles(username);
      await expect(roles).toContainText(ROLE_LABELS.catalog_editor);
      await expect(roles).toContainText(ROLE_LABELS.custody_operator);
      await expect(roles).not.toContainText(ROLE_LABELS.admin);
      await expect(adminUsersPage.userRow(username)).toContainText('Đã phân quyền');

      // 5. The server refuses admin even when the UI is bypassed.
      const me = (await (await page.request.get('/api/v1/auth/me')).json()) as { data: { csrfToken: string } };
      const userId = await adminUsersPage.userIdOf(username);
      const forced = await page.request.put(`/api/v1/admin/users/${userId}/roles`, {
        data: { roles: ['admin'] },
        headers: { 'X-CSRF-TOKEN': me.data.csrfToken },
      });
      expect(forced.status()).toBe(400);

      // 6. The new user now gets past the pending screen and may pick any custodian, starting at HQ.
      await shell.logout();
      await shell.loginWithKeycloak(username, 'Qlac@1234');
      await expect(shell.pendingOnboardingCard).toBeHidden();
      await expect(shell.activeCustodianSelect).toContainText('Kho TSC (#1)');
      await shell.switchCustodian('BM Vũng Tàu (#4)');
      await expect(shell.activeCustodianSelect).toContainText('BM Vũng Tàu (#4)');
    } finally {
      await deleteKeycloakUser(username);
    }
  });
});
