import { expect, test } from '../fixtures';
import { API_BASE, idFromEnvelope } from '../pages/base.page';
import { AN_GIANG, BOOK, HEADQUARTERS, SHEET } from '../support/reference';

const HQ = HEADQUARTERS.shortLabel;
const BRANCH = AN_GIANG.shortLabel;

test('allocation review: agent contract check -> usage of the requesting unit', async ({
  shell,
  api,
  agentsPage,
  requestsPage,
  usageReportPage,
  runTag,
  trackTemplate,
}) => {
  test.setTimeout(120_000);
  const tplCode = `BC-MAU-${runTag}`;
  const agentCode = `DL-${runTag}`;
  const contractNumber = `HD-${runTag}`;
  const requestCode = `DN-${runTag}`;

  const templateId = await api.createTemplate({
    code: tplCode,
    version: 1,
    name: `Mẫu báo cáo ${runTag}`,
    promulgationDecision: 'QĐ-BC-01',
    approvedAt: '2026-01-10',
    ownershipScope: 'HQ_SHARED',
    distributionUnitId: BOOK.id,
    managementUnitId: SHEET.id,
    trackingMode: 'QUANTITY',
    plyCount: 1,
    contentMode: 'WITH_CONTENT',
  });
  trackTemplate(templateId);
  const line = { templateId, packagingUnitId: SHEET.id, quantity: 40 };
  await api.post(
    `${API_BASE}/custody/stock-receipts`,
    {
      code: `PN-${runTag}`,
      receivingCustodianId: HEADQUARTERS.id,
      receivedOn: '2026-01-15',
      lines: [{ ...line, quantity: 100, unitPrice: 500 }],
    },
    201,
  );
  const allocation = await api.post(
    `${API_BASE}/custody/allocations`,
    { code: `CP-${runTag}`, fromCustodianId: HEADQUARTERS.id, toCustodianId: AN_GIANG.id, allocatedOn: '2026-01-16', lines: [line] },
    201,
  );
  await api.post(
    `${API_BASE}/custody/allocations/${idFromEnvelope(await allocation.json())}/confirm`,
    { confirmedByCustodianId: AN_GIANG.id },
    204,
  );
  await api.post(
    `${API_BASE}/custody/temporary-declarations`,
    {
      declaringCustodianId: HEADQUARTERS.id,
      holderCustodianId: AN_GIANG.id,
      issuedAt: new Date().toISOString(),
      source: 'PHONE',
      lines: [{ templateId, quantity: 7 }],
    },
    201,
  );

  await shell.gotoRoute('agents');
  await shell.switchCustodian(BRANCH);
  await agentsPage.addButton.click();
  await agentsPage.input('Mã đại lý *').fill(agentCode.toLowerCase());
  await agentsPage.input('Tên đại lý *').fill(`Đại lý ${runTag}`);
  await agentsPage.input('Số hợp đồng').fill(contractNumber);
  await agentsPage.submitExpectingFieldErrors('Lưu đại lý');
  await expect(agentsPage.fieldError('Hiệu lực từ')).toBeVisible();
  await agentsPage.input('Số hợp đồng').fill('');
  expect((await agentsPage.save()).status()).toBe(201);
  await expect(agentsPage.dialog).toBeHidden();
  await agentsPage.search(`Đại lý ${runTag}`);
  await expect(agentsPage.row(agentCode)).toContainText('Chưa có hợp đồng');

  await shell.navigateViaSidebar('allocation-requests');
  await requestsPage.submitButton.click();
  await requestsPage.input('Mã đại lý nhận').fill(`KHONG-CO-${runTag}`);
  await expect(agentsPage.hint).toContainText('Không có đại lý này trong danh mục');
  await requestsPage.input('Mã đại lý nhận').fill(`Đại lý ${runTag}`);
  await agentsPage.hint.getByRole('button', { name: agentCode }).click();
  await expect(requestsPage.input('Mã đại lý nhận')).toHaveValue(agentCode);
  await expect(agentsPage.hint).toContainText('Chưa có hợp đồng còn hiệu lực');
  await requestsPage.cancel();
  expect((await requestsPage.submit({ code: requestCode, agentCode, templateCode: tplCode, quantity: 5 })).status()).toBe(201);

  await shell.navigateViaSidebar('agents');
  await agentsPage.search(agentCode);
  await agentsPage.row(agentCode).getByRole('button', { name: 'Thêm hợp đồng' }).click();
  await agentsPage.input('Số hợp đồng *').fill(contractNumber);
  expect((await agentsPage.clickForResponse('Lưu hợp đồng', 'POST', '/contracts')).ok()).toBe(true);
  await expect(agentsPage.row(agentCode)).toContainText('Còn hiệu lực');

  await shell.switchCustodian(HQ);
  await shell.navigateViaSidebar('allocation-requests');
  await requestsPage.expand(requestCode);
  await expect(agentsPage.hint).toContainText(`Hợp đồng ${contractNumber} còn hiệu lực`);
  await requestsPage.page.getByRole('link', { name: `Xem tình hình sử dụng của ${AN_GIANG.shortLabel}` }).click();

  const branchRow = usageReportPage.rows.filter({ hasText: tplCode });
  await expect(branchRow).toHaveCount(1);
  expect(await usageReportPage.figures(branchRow)).toEqual(['0', '40', '0', '0', '0', '7', '33']);
  const csv = await usageReportPage.triggerCsvDownload(usageReportPage.exportButton);
  expect(csv.hasUtf8Bom).toBe(true);
  expect(csv.text).toContain(tplCode);

  await shell.navigateViaSidebar('agents');
  await agentsPage.search(contractNumber);
  await agentsPage.row(agentCode).getByRole('button', { name: 'Chấm dứt' }).click();
  await agentsPage.submitExpectingFieldErrors('Chấm dứt hợp đồng');
  await expect(agentsPage.fieldError('Lý do')).toBeVisible();
  await agentsPage.input('Lý do *').fill('Đại lý nghỉ');
  expect((await agentsPage.clickForResponse('Chấm dứt hợp đồng', 'POST', '/terminate')).status()).toBe(204);
  await expect(agentsPage.row(agentCode)).toContainText('Đã chấm dứt');
  await expect(agentsPage.row(agentCode).getByRole('button', { name: 'Chấm dứt' })).toHaveCount(0);
});
