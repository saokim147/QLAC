import { expect, test } from '../fixtures';

test.describe('Hash routing and authenticated workspace persistence across hard reloads', () => {
  test('preserves hash route, authenticated user, and custodian scope after page.reload()', async ({
    shell,
    page,
  }) => {
    await shell.loginWithKeycloak('qldl.binhduong');

    await shell.navigateViaSidebar('allocations');
    await expect(page).toHaveURL(/#\/allocations$/);
    await expect(
      page.getByRole('heading', { name: 'Cấp phát & Xác nhận giao nhận' }),
    ).toBeVisible();

    await page.reload();
    await expect(page).toHaveURL(/#\/allocations$/);
    await expect(
      page.getByRole('heading', { name: 'Cấp phát & Xác nhận giao nhận' }),
    ).toBeVisible();
    // Every onboarded user may pick any custodian; the assigned one stays the default.
    await expect(shell.activeCustodianSelect).toContainText('BM Bình Dương (#3)');
    await expect(shell.authenticatedUser).toContainText('qldl.binhduong');

    // Cold load of a deep link served by QLAC.Server's UseFileServer()
    await shell.gotoRoute('print-batches');
    await expect(page.getByRole('heading', { name: 'Danh mục Lô in ấn chỉ' })).toBeVisible();

    // Unknown hash falls back to the stock route instead of a blank page
    await page.goto('/#/khong-ton-tai');
    await expect(page.getByRole('heading', { name: 'Tồn kho đơn vị' })).toBeVisible();
  });
});
