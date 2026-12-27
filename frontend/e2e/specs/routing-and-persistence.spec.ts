import { expect, test } from '../fixtures';
import { BINH_DUONG } from '../support/reference';

test.describe('Hash routing and authenticated workspace persistence across hard reloads', () => {
  test('preserves hash route, authenticated user, and custodian scope after page.reload()', async ({
    shell,
    page,
    allocationsPage,
    batchesPage,
    stockPage,
  }) => {
    await shell.loginWithKeycloak('qldl.binhduong');

    await shell.navigateViaSidebar('allocations');
    await expect(page).toHaveURL(/#\/allocations$/);
    await expect(allocationsPage.heading).toBeVisible();

    await page.reload();
    await expect(page).toHaveURL(/#\/allocations$/);
    await expect(allocationsPage.heading).toBeVisible();
    await expect(shell.activeCustodianBadge).toContainText(BINH_DUONG.shortLabel);
    await expect(shell.authenticatedUser).toContainText('qldl.binhduong');

    await shell.gotoRoute('print-batches');
    await expect(batchesPage.heading).toBeVisible();

    await page.goto('/#/khong-ton-tai');
    await expect(stockPage.heading).toBeVisible();
  });

  test('hides the sidebar, keeps it hidden after page.reload() and shows it again', async ({ shell, page, stockPage }) => {
    await shell.gotoRoute('stock');
    await shell.sidebarToggle.click();
    await expect(shell.mainNav).toBeHidden();
    await expect(shell.sidebarToggle).toHaveAccessibleName('Hiện menu');

    await page.reload();
    await expect(stockPage.heading).toBeVisible();
    await expect(shell.mainNav).toBeHidden();

    await shell.sidebarToggle.click();
    await expect(shell.mainNav).toBeVisible();
  });
});
