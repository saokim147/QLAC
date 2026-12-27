import { expect, test } from '../fixtures';
import { API_BASE } from '../pages/base.page';
import { AN_GIANG, BOOK, HEADQUARTERS, SHEET, serialSchema } from '../support/reference';

const HQ = HEADQUARTERS.shortLabel;
const BRANCH = AN_GIANG.shortLabel;

test('allocation request: ask -> reject one -> allocate less than asked -> confirm', async ({
  shell,
  api,
  requestsPage,
  allocationsPage,
  stockPage,
  runTag,
  trackTemplate,
}) => {
  test.setTimeout(120_000);
  const tplCode = `DN-MAU-${runTag}`;
  const code = `DN-A-${runTag}`;
  const refusedCode = `DN-B-${runTag}`;
  const allocationCode = `CPDN-${runTag}`;

  const templateId = await api.createTemplate({
    code: tplCode,
    version: 1,
    name: `Mẫu đề nghị ${runTag}`,
    promulgationDecision: 'QĐ-DN-01',
    approvedAt: '2026-01-10',
    ownershipScope: 'HQ_SHARED',
    distributionUnitId: BOOK.id,
    managementUnitId: SHEET.id,
    trackingMode: 'SERIALIZED',
    serialSchemaId: serialSchema('25').id,
    plyCount: 1,
    contentMode: 'WITH_CONTENT',
  });
  trackTemplate(templateId);
  await api.post(
    `${API_BASE}/custody/stock-receipts`,
    {
      code: `PNDN-${runTag}`,
      receivingCustodianId: HEADQUARTERS.id,
      receivedOn: '2026-01-15',
      lines: [
        { templateId, packagingUnitId: SHEET.id, quantity: 100, unitPrice: 500, serialFrom: '250000001', serialTo: '250000100' },
      ],
    },
    201,
  );

  await shell.gotoRoute('allocation-requests');
  await shell.switchCustodian(HQ);
  await expect(shell.mainNav.getByRole('link', { name: 'Duyệt đề nghị cấp' })).toBeVisible();
  await expect(shell.mainNav.getByRole('link', { name: 'Đề nghị cấp ấn chỉ' })).toHaveCount(0);
  await expect(requestsPage.submitButton).toHaveCount(0);
  await shell.switchCustodian(BRANCH);
  await expect(shell.mainNav.getByRole('link', { name: 'Đề nghị cấp ấn chỉ' })).toBeVisible();
  for (const requestCode of [code, refusedCode]) {
    const submitted = await requestsPage.submit({
      code: requestCode,
      agentCode: 'DL-DN',
      templateCode: tplCode,
      quantity: 40,
    });
    expect(submitted.status()).toBe(201);
    await expect(requestsPage.row(requestCode)).toContainText('Chờ duyệt');
  }
  await expect(requestsPage.row(code).getByRole('button', { name: 'Rút đề nghị' })).toBeVisible();
  await expect(requestsPage.row(code).getByRole('button', { name: 'Cấp phát' })).toHaveCount(0);

  await shell.switchCustodian(HQ);
  await requestsPage.pendingTab.click();
  await expect(requestsPage.row(code)).toBeVisible();
  await expect(shell.pendingRequestBadge).toHaveText(String(await requestsPage.rows.count()));
  await requestsPage.openStep(refusedCode, 'Từ chối');
  await requestsPage.submitExpectingFieldErrors('Từ chối');
  await expect(requestsPage.fieldError('Lý do')).toBeVisible();
  expect((await requestsPage.close('Từ chối', 'Chưa quyết toán kỳ trước')).status()).toBe(204);
  await expect(requestsPage.row(refusedCode)).toHaveCount(0);

  await requestsPage.openStep(code, 'Cấp phát');
  await expect(allocationsPage.input('Đơn vị cấp')).toBeDisabled();
  await expect(allocationsPage.input('Cấp cho đơn vị')).toBeDisabled();
  await expect(allocationsPage.input('Mã đại lý nhận')).toHaveValue('DL-DN');
  await allocationsPage.dialog.getByRole('button', { name: /250000001 → 250000100/ }).click();
  await expect(allocationsPage.input('Đến seri dòng 1')).toHaveValue('250000040');
  await expect(requestsPage.answeredRequest).toContainText('đề nghị 40, phiếu này cấp 40, đơn vị đề nghị còn tồn 0');

  await allocationsPage.input('Mã phiếu cấp phát *').fill(allocationCode);
  await allocationsPage.input('Đến seri dòng 1').fill('250000041');
  await allocationsPage.input('Số lượng dòng 1').fill('41');
  await allocationsPage.submitExpectingFieldErrors('Lập phiếu cấp phát');
  await expect(allocationsPage.fieldError('Số lượng')).toContainText('vượt quá 40');
  await allocationsPage.input('Đến seri dòng 1').fill('250000030');
  await allocationsPage.input('Số lượng dòng 1').fill('30');
  expect((await allocationsPage.submit()).status()).toBe(201);
  await expect(requestsPage.row(code)).toHaveCount(0);

  await shell.switchCustodian(BRANCH);
  await requestsPage.allTab.click();
  await expect(requestsPage.row(refusedCode)).toContainText('Từ chối');
  await requestsPage.expand(refusedCode);
  await expect(requestsPage.details).toContainText('Chưa quyết toán kỳ trước');
  await requestsPage.expand(refusedCode);
  await expect(requestsPage.row(code)).toContainText('Đã cấp phát');
  await requestsPage.expand(code);
  await expect(requestsPage.details).toContainText(allocationCode);
  await expect(requestsPage.details).toContainText('đề nghị 40 seri, cấp 30');

  await shell.navigateViaSidebar('allocations');
  await allocationsPage.selectTab('pending');
  await expect(allocationsPage.allocationRow(allocationCode)).toContainText('Theo đề nghị của cấp dưới');
  await allocationsPage.confirmAllocation(allocationCode);
  await shell.navigateViaSidebar('stock');
  await stockPage.filterByTemplate(tplCode);
  await expect(stockPage.holdingRow('250000001', '250000030', tplCode)).toContainText('AVAILABLE');
});
