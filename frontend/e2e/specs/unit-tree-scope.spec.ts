import { expect, test } from '../fixtures';
import { AN_GIANG, AN_GIANG_DEPARTMENT, BINH_DUONG, HEADQUARTERS } from '../support/reference';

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
  await expect(page.getByRole('option')).toHaveText([HEADQUARTERS.shortLabel]);
  await page.keyboard.press('Escape');
  await receiptsPage.cancel();
  await shell.switchCustodian(AN_GIANG.shortLabel);
  await expect(newReceipt).toHaveCount(0);
  await shell.navigateViaSidebar('stock');
  await expect(page.getByRole('heading', { name: 'Tồn kho đơn vị' })).toBeVisible();
  await expect(shell.apiErrorBanner).toHaveCount(0);
  expect(await stockStatus(AN_GIANG_DEPARTMENT.id)).toBe(200);
  await shell.logout();

  for (const { username, unit, others } of [
    { username: 'qldl.angiang', unit: AN_GIANG, others: [HEADQUARTERS, BINH_DUONG, AN_GIANG_DEPARTMENT] },
    { username: 'pkt01.angiang', unit: AN_GIANG_DEPARTMENT, others: [HEADQUARTERS, AN_GIANG, BINH_DUONG] },
  ]) {
    await shell.loginWithKeycloak(username);
    await expect(shell.activeCustodianBadge).toHaveText(unit.shortLabel);
    expect(await stockStatus(unit.id)).toBe(200);
    for (const other of others) expect(await stockStatus(other.id)).toBe(403);
    for (const route of ['receipts', 'allocation-requests', 'allocations', 'recalls', 'temporary-declarations', 'usage-report', 'agents'] as const) {
      await shell.navigateViaSidebar(route);
      await page.waitForLoadState('networkidle');
      await expect(shell.apiErrorBanner).toHaveCount(0);
    }
    await shell.logout();
  }
});
