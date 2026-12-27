import { expect, test } from '../fixtures';
import { API_BASE } from '../pages/base.page';
import { AN_GIANG, BOOK, SHEET, serialSchema } from '../support/reference';

const BRANCH = AN_GIANG.shortLabel;

test('agent stock: hand out -> declare part of it sold -> take back the rest', async ({
  shell,
  api,
  agentTransfersPage,
  declarationsPage,
  stockPage,
  runTag,
  trackTemplate,
}) => {
  test.setTimeout(120_000);
  const tplCode = `GDL-MAU-${runTag}`;
  const agentCode = `DL-${runTag}`.toUpperCase();
  const uncontracted = `DLX-${runTag}`.toUpperCase();

  const templateId = await api.createTemplate({
    code: tplCode,
    version: 1,
    name: `Mẫu giao đại lý ${runTag}`,
    promulgationDecision: 'QĐ-GDL-01',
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
      code: `PN-${runTag}`,
      receivingCustodianId: AN_GIANG.id,
      receivedOn: '2026-01-15',
      lines: [{ templateId, packagingUnitId: SHEET.id, quantity: 10, serialFrom: '250000101', serialTo: '250000110', unitPrice: 500 }],
    },
    201,
  );
  await api.post(
    `${API_BASE}/custody/retail-agents`,
    {
      code: agentCode,
      name: 'Nguyễn Văn An',
      managingCustodianId: AN_GIANG.id,
      contract: { contractNumber: `HD-${runTag}`, startsOn: '2026-01-01', endsOn: null },
    },
    201,
  );
  await api.post(
    `${API_BASE}/custody/retail-agents`,
    { code: uncontracted, name: 'Chưa ký', managingCustodianId: AN_GIANG.id, contract: null },
    201,
  );

  await shell.gotoRoute('agent-transfers');
  await shell.switchCustodian(BRANCH);
  await agentTransfersPage.handOutButton.click();
  await agentTransfersPage.input('Đại lý *').fill(uncontracted);
  await expect(agentTransfersPage.dialog).toContainText('Không có đại lý phù hợp còn hợp đồng hiệu lực.');
  await agentTransfersPage.submitExpectingFieldErrors('Giao cho đại lý');
  await expect(agentTransfersPage.dialog).toContainText('Vui lòng chọn đại lý.');
  await agentTransfersPage.input('Đại lý *').fill(agentCode);
  await agentTransfersPage.pickAgent(agentCode);
  await agentTransfersPage.input('Mã phiếu *').fill(`GDL-${runTag}`);
  await agentTransfersPage.fillSerials(tplCode, '250000101', '250000111');
  expect((await agentTransfersPage.submit('Giao cho đại lý')).status()).toBe(409);
  await agentTransfersPage.input('Đến seri dòng 1').fill('250000106');
  expect((await agentTransfersPage.submit('Giao cho đại lý')).status()).toBe(201);
  await expect(agentTransfersPage.dialog).toBeHidden();
  await expect(agentTransfersPage.held(agentCode)).toContainText('250000101 → 250000106');
  await expect(agentTransfersPage.transfer(`GDL-${runTag}`)).toContainText('Giao cho đại lý');

  await agentTransfersPage.held(agentCode).getByRole('button', { name: 'Khai báo đã bán' }).click();
  await expect(declarationsPage.input('Người bán')).toContainText(agentCode);
  await expect(declarationsPage.input('Từ seri dòng 1')).toHaveValue('250000101');
  await declarationsPage.input('Đến seri dòng 1').fill('250000102');
  await declarationsPage.input('Giờ phát hành *').fill('00:00');
  expect((await declarationsPage.submit()).status()).toBe(201);
  await expect(agentTransfersPage.held(agentCode)).toContainText('250000103 → 250000106');

  await agentTransfersPage.held(agentCode).getByRole('button', { name: 'Nhận lại' }).click();
  await agentTransfersPage.input('Mã phiếu *').fill(`NL-${runTag}`);
  await agentTransfersPage.fillSerials(tplCode, '250000105', '250000106');
  expect((await agentTransfersPage.submit('Nhận lại')).status()).toBe(201);
  await expect(agentTransfersPage.held(agentCode)).toContainText('250000103 → 250000104');
  await expect(agentTransfersPage.transfer(`NL-${runTag}`)).toContainText('Nhận lại từ đại lý');

  await shell.navigateViaSidebar('temporary-declarations');
  await expect(declarationsPage.row(tplCode)).toContainText(agentCode);
  await declarationsPage.findSerial('250000103');
  await expect(declarationsPage.match(tplCode)).toContainText('Đại lý đang giữ');
  await expect(declarationsPage.match(tplCode)).toContainText(agentCode);
  await declarationsPage.row(tplCode).getByRole('button', { name: 'Hủy khai báo' }).click();
  await declarationsPage.input('Lý do *').fill('Nhầm số seri');
  expect((await declarationsPage.clickForResponse('Hủy khai báo', 'POST', '/cancel')).status()).toBe(204);

  await shell.navigateViaSidebar('stock');
  await stockPage.filterByTemplate(tplCode);
  await expect(stockPage.holdingRow('250000101', '250000104', tplCode)).toContainText(agentCode);
  await expect(stockPage.holdingRow('250000105', '250000110', tplCode)).toContainText('AVAILABLE');
});
