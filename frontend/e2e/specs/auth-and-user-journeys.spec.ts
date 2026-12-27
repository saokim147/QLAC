import { expect, test } from '../fixtures';
import { API_BASE } from '../pages/base.page';
import { AN_GIANG, BOOK, HEADQUARTERS, SHEET } from '../support/reference';

test.describe('OIDC Authorization Code + PKCE with Keycloakify React Theme, Self-Registration, Multi-User Custody & Logout', () => {
  test('Keycloakify React login/register theme redirects via OIDC PKCE, lands on pending-onboarding screen, and blocks business APIs with 403 until logged out', async ({
    shell,
    page,
    runTag,
  }) => {
    const username = `e2euser.${runTag.toLowerCase()}`;

    await page.goto('/');
    const appOrigin = new URL(page.url()).origin;
    await expect(shell.ssoLoginLink).toBeVisible();
    await expect(shell.ssoRegisterLink).toBeVisible();

    await shell.ssoLoginLink.click();
    await expect(shell.loginForm).toBeVisible();
    expect(new URL(page.url()).origin).not.toBe(appOrigin);

    await shell.loginUsernameInput.fill('kt.tsc');
    await shell.loginPasswordInput.fill('WrongPassword!');
    await shell.loginSubmitButton.click();
    await expect(page.getByTestId('api-error-banner')).toBeVisible();

    await shell.authTabRegister.click();
    await expect(shell.registerForm).toBeVisible();
    await shell.registerLastNameInput.fill('User');
    await shell.registerFirstNameInput.fill('E2E');
    await shell.registerUsernameInput.fill(username);
    await shell.registerEmailInput.fill(`${username}@qlac.local`);
    await shell.registerPasswordInput.fill('Qlac@1234');
    await shell.registerConfirmPasswordInput.fill('Qlac@1234');
    await shell.registerSubmitButton.click();

    await expect(page.getByTestId('auth-pending-onboarding-card')).toBeVisible();
    expect(new URL(page.url()).origin).toBe(appOrigin);
    await expect(page.getByTestId('auth-pending-onboarding-card')).toContainText(username);

    const meRes = await page.request.get(`${API_BASE}/auth/me`);
    expect(meRes.ok()).toBe(true);
    const meJson = (await meRes.json()) as {
      data: {
        isAuthenticated: boolean;
        isOnboarded: boolean;
        accessTokenExpiresAt: string | null;
        refreshTokenExpiresAt: string | null;
      };
    };
    expect(meJson.data.isAuthenticated).toBe(true);
    expect(meJson.data.isOnboarded).toBe(false);
    expect(meJson.data.accessTokenExpiresAt).toBeTruthy();
    expect(meJson.data.refreshTokenExpiresAt).toBeTruthy();

    const blocked = await page.request.get(`${API_BASE}/catalog/certificate-templates`);
    expect(blocked.status()).toBe(403);

    await page.getByTestId('logout-button').click();
    await expect(shell.ssoLoginLink).toBeVisible();
  });

  test('authenticated multi-user custody handshake (kt.tsc -> qldl.angiang) and RP-initiated OIDC logout', async ({
    shell,
    allocationsPage,
    runTag,
    trackTemplate,
    api,
    page,
  }) => {
    const tplCode = `SSO-${runTag}`;
    const receiptCode = `PN-SSO-${runTag}`;
    const allocCode = `CP-SSO-${runTag}`;

    await shell.loginWithKeycloak('kt.tsc');

    const meRes = await page.request.get(`${API_BASE}/auth/me`);
    const me = ((await meRes.json()) as {
      data: {
        username: string;
        accessTokenExpiresAt: string;
        refreshTokenExpiresAt: string;
      };
    }).data;
    expect(me.username).toBe('kt.tsc');
    expect(Date.parse(me.refreshTokenExpiresAt)).toBeGreaterThan(Date.parse(me.accessTokenExpiresAt));

    const tplId = await api.createTemplate({
      code: tplCode,
      version: 1,
      name: `Mẫu SSO ${runTag}`,
      promulgationDecision: 'QĐ-SSO-01',
      approvedAt: '2026-01-10',
      ownershipScope: 'HQ_SHARED',
      distributionUnitId: BOOK.id,
      managementUnitId: SHEET.id,
      trackingMode: 'QUANTITY',
      plyCount: 1,
      contentMode: 'BLANK',
    });
    trackTemplate(tplId);

    await api.post(
      `${API_BASE}/custody/stock-receipts`,
      {
        code: receiptCode,
        receivingCustodianId: HEADQUARTERS.id,
        receivedOn: '2026-01-15',
        lines: [{ templateId: tplId, quantity: 10, packagingUnitId: SHEET.id, unitPrice: 500 }],
      },
      201,
    );

    await api.post(
      `${API_BASE}/custody/allocations`,
      {
        code: allocCode,
        fromCustodianId: HEADQUARTERS.id,
        toCustodianId: AN_GIANG.id,
        allocatedOn: '2026-01-16',
        lines: [{ templateId: tplId, quantity: 4, packagingUnitId: SHEET.id }],
      },
      201,
    );

    await shell.logout();

    await shell.loginWithKeycloak('qldl.angiang');
    await shell.navigateViaSidebar('allocations');
    await allocationsPage.selectTab('pending');
    await expect(allocationsPage.allocationRow(allocCode)).toBeVisible();
    await allocationsPage.confirmAllocation(allocCode);
    await expect(allocationsPage.allocationRow(allocCode)).toHaveCount(0);

    await allocationsPage.selectTab('confirmed');
    await expect(allocationsPage.allocationRow(allocCode)).toContainText('qldl.angiang');

    await shell.logout();
    const afterLogout = await page.request.get(`${API_BASE}/custody/custodians/${AN_GIANG.id}/stock`);
    expect(afterLogout.status()).toBe(401);
  });
});
