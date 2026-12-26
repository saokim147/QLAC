import { expect, test } from '../fixtures';

test('headquarters views every warehouse read-only, while a company and a department see only their own', async ({
  shell,
  page,
  receiptsPage,
}) => {
  test.setTimeout(90_000);
  const newReceipt = page.getByRole('button', { name: 'Nhập kho mới' });
  const stockStatus = async (custodianId: number) =>
    (await page.request.get(`/api/v1/custody/custodians/${custodianId}/stock`)).status();

  await shell.loginWithKeycloak('kt.tsc');
  await shell.gotoRoute('receipts');
  await expect(newReceipt).toBeVisible();
  await newReceipt.click();
  await receiptsPage.input('Đơn vị nhận kho').click();
  await expect(page.getByRole('option')).toHaveText(['Kho TSC (#1)']);
  await page.keyboard.press('Escape');
  await receiptsPage.cancel();
  await shell.switchCustodian('BM An Giang (#2)');
  await expect(newReceipt).toHaveCount(0);
  await shell.navigateViaSidebar('stock');
  await expect(page.getByRole('heading', { name: 'Tồn kho đơn vị' })).toBeVisible();
  await expect(shell.apiErrorBanner).toHaveCount(0);
  expect(await stockStatus(101)).toBe(200);
  await shell.logout();

  for (const { username, unit, own, others } of [
    { username: 'qldl.angiang', unit: 'BM An Giang (#2)', own: 2, others: [1, 3, 101] },
    { username: 'pkt01.angiang', unit: 'PKT 01 — An Giang (#101)', own: 101, others: [1, 2, 3] },
  ]) {
    await shell.loginWithKeycloak(username);
    await expect(shell.activeCustodianBadge).toHaveText(unit);
    expect(await stockStatus(own)).toBe(200);
    for (const other of others) expect(await stockStatus(other)).toBe(403);
    for (const route of ['receipts', 'allocation-requests', 'allocations', 'recalls', 'temporary-declarations', 'usage-report', 'agents'] as const) {
      await shell.navigateViaSidebar(route);
      await page.waitForLoadState('networkidle');
      await expect(shell.apiErrorBanner).toHaveCount(0);
    }
    await shell.logout();
  }
});
