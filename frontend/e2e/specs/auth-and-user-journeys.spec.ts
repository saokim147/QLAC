import { expect, test } from '../fixtures';
import { API_BASE } from '../pages/base.page';

test.describe('Keycloak SSO Login, Self-Registration, Token Expiry Metadata, Multi-User Custody & Logout', () => {
  test('self-registration lands on pending-onboarding screen and blocks business APIs with 403 until logged out', async ({
    shell,
    page,
  }) => {
    const suffix = Date.now().toString(36).slice(-6);
    const username = `e2euser.${suffix}`;

    await page.goto('/');
    await expect(page.getByTestId('auth-signin-card')).toBeVisible();

    await shell.ssoRegisterLink.click();
    await page.locator('#firstName').fill('E2E');
    await page.locator('#lastName').fill('User');
    await page.locator('#email').fill(`${username}@qlac.local`);
    await page.locator('#username').fill(username);
    await page.locator('#password').fill('Qlac@1234');
    await page.locator('#password-confirm').fill('Qlac@1234');
    await page.getByRole('button', { name: /register/i }).click();

    await expect(page.getByTestId('auth-pending-onboarding-card')).toBeVisible();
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
    await expect(page.getByTestId('auth-signin-card')).toBeVisible();
  });

  test('authenticated multi-user custody handshake (kt.tsc -> qldl.angiang) and clean logout', async ({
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

    // 1. Login as HQ (kt.tsc, #1)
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
      distributionUnitId: 1,
      managementUnitId: 3,
      trackingMode: 'QUANTITY',
      plyCount: 1,
      contentMode: 'BLANK',
    });
    trackTemplate(tplId);

    await api.post(`${API_BASE}/custody/stock-receipts`, {
      code: receiptCode,
      receivingCustodianId: 1,
      receivedOn: '2026-01-15',
      lines: [{ templateId: tplId, quantity: 10, packagingUnitId: 3, unitPrice: 500 }],
    }, 201);

    await api.post(`${API_BASE}/custody/allocations`, {
      code: allocCode,
      fromCustodianId: 1,
      toCustodianId: 2,
      allocatedOn: '2026-01-16',
      lines: [{ templateId: tplId, quantity: 4, packagingUnitId: 3 }],
    }, 201);

    // Logout kt.tsc
    await shell.logout();

    // 2. Login as BM An Giang (qldl.angiang, #2) and confirm the allocation
    await shell.loginWithKeycloak('qldl.angiang');
    await shell.navigateViaSidebar('allocations');
    await allocationsPage.selectTab('pending');
    await expect(allocationsPage.allocationRow(allocCode)).toBeVisible();
    await allocationsPage.confirmAllocation(allocCode);
    await expect(allocationsPage.allocationRow(allocCode)).toHaveCount(0);

    // Verify server stamped ConfirmedBy = qldl.angiang
    await allocationsPage.selectTab('confirmed');
    await expect(allocationsPage.allocationRow(allocCode)).toContainText('qldl.angiang');

    // Logout and verify protected API returns 401
    await shell.logout();
    const afterLogout = await page.request.get(`${API_BASE}/custody/custodians/2/stock`);
    expect(afterLogout.status()).toBe(401);
  });
});
