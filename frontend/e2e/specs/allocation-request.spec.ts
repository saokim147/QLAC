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
  await expect(shell.reviewRequestsLink).toBeVisible();
  await expect(shell.requestsLink).toHaveCount(0);
  await expect(requestsPage.submitButton).toHaveCount(0);
  await shell.switchCustodian(BRANCH);
  await expect(shell.requestsLink).toBeVisible();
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
  await expect(requestsPage.withdrawButton(code)).toBeVisible();
  await expect(requestsPage.allocateButton(code)).toHaveCount(0);

  await shell.switchCustodian(HQ);
  await requestsPage.pendingTab.click();
  await expect(requestsPage.row(code)).toBeVisible();
  await expect(shell.pendingRequestBadge).toHaveText(String(await requestsPage.rows.count()));
  await requestsPage.openStep(refusedCode, 'Từ chối');
  await requestsPage.refuseButton.click();
  await expect(requestsPage.reasonError).toBeVisible();
  expect((await requestsPage.close('Từ chối', 'Chưa quyết toán kỳ trước')).status()).toBe(204);
  await expect(requestsPage.row(refusedCode)).toHaveCount(0);

  await requestsPage.openStep(code, 'Cấp phát');
  await expect(allocationsPage.fromCustodianSelect).toBeDisabled();
  await expect(allocationsPage.toCustodianSelect).toBeDisabled();
  await expect(allocationsPage.receivingAgentInput).toHaveValue('DL-DN');
  await allocationsPage.suggestedRange('250000001', '250000100').click();
  await expect(allocationsPage.serialToInput).toHaveValue('250000040');
  await expect(requestsPage.answeredRequest).toContainText('đề nghị 40, phiếu này cấp 40, đơn vị đề nghị còn tồn 0');

  await allocationsPage.codeInput.fill(allocationCode);
  await allocationsPage.serialToInput.fill('250000041');
  await allocationsPage.quantityInput.fill('41');
  await allocationsPage.submitButton.click();
  await expect(allocationsPage.quantityError).toContainText('vượt quá 40');
  await allocationsPage.serialToInput.fill('250000030');
  await allocationsPage.quantityInput.fill('30');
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
