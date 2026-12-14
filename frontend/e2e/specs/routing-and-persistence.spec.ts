import { expect, test } from '../fixtures';

test.describe('Hash routing and workspace persistence across hard reloads', () => {
  test('preserves hash route, active custodian, active username and role mode after page.reload()', async ({
    shell,
    page,
  }) => {
    await shell.gotoRoute('stock');
    await shell.switchCustodian(/BM Bình Dương \(#3\)/);
    await shell.setActiveUser('qa.binhduong');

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
    await expect(shell.activeCustodianTrigger()).toContainText('BM Bình Dương (#3)');
    await expect(shell.activeUserInput()).toHaveValue('qa.binhduong');

    // Leadership mode is a write guard: it must survive a reload too
    await shell.setRoleMode('leadership');
    await shell.navigateViaSidebar('templates');
    await page.reload();
    await expect(page).toHaveURL(/#\/templates$/);
    await expect(page.getByRole('heading', { name: 'Danh mục Mẫu ấn chỉ' })).toBeVisible();
    await expect(shell.roleModeToggle('leadership')).toHaveAttribute('aria-pressed', 'true');
    await expect(shell.activeCustodianTrigger()).toContainText('BM Bình Dương (#3)');
    await expect(shell.activeUserInput()).toHaveValue('qa.binhduong');

    // Cold load of a deep link served by QLAC.Server's UseFileServer()
    await shell.gotoRoute('print-batches');
    await expect(page.getByRole('heading', { name: 'Danh mục Lô in ấn chỉ' })).toBeVisible();

    // Unknown hash falls back to the stock route instead of a blank page
    await page.goto('/#/khong-ton-tai');
    await expect(page.getByRole('heading', { name: 'Tồn kho đơn vị' })).toBeVisible();
  });
});
