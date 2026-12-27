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
  await agentTransfersPage.agentInput.fill(uncontracted);
  await expect(agentTransfersPage.dialog).toContainText('Không có đại lý phù hợp còn hợp đồng hiệu lực.');
  await agentTransfersPage.handOutSubmitButton.click();
  await expect(agentTransfersPage.dialog).toContainText('Vui lòng chọn đại lý.');
  await agentTransfersPage.agentInput.fill(agentCode);
  await agentTransfersPage.pickAgent(agentCode);
  await agentTransfersPage.codeInput.fill(`GDL-${runTag}`);
  await agentTransfersPage.fillSerials(tplCode, '250000101', '250000111');
  expect((await agentTransfersPage.submit('Giao cho đại lý')).status()).toBe(409);
  await agentTransfersPage.serialToInput.fill('250000106');
  expect((await agentTransfersPage.submit('Giao cho đại lý')).status()).toBe(201);
  await expect(agentTransfersPage.dialog).toBeHidden();
  await expect(agentTransfersPage.held(agentCode)).toContainText('250000101 → 250000106');
  await expect(agentTransfersPage.transfer(`GDL-${runTag}`)).toContainText('Giao cho đại lý');

  await agentTransfersPage.declareSoldButton(agentCode).click();
  await expect(declarationsPage.sellerInput).toContainText(agentCode);
  await expect(declarationsPage.serialFromInput).toHaveValue('250000101');
  await declarationsPage.serialToInput.fill('250000102');
  await declarationsPage.issuedTimeInput.fill('00:00');
  expect((await declarationsPage.submit()).status()).toBe(201);
  await expect(agentTransfersPage.held(agentCode)).toContainText('250000103 → 250000106');

  await agentTransfersPage.takeBackButton(agentCode).click();
  await agentTransfersPage.codeInput.fill(`NL-${runTag}`);
  await agentTransfersPage.fillSerials(tplCode, '250000105', '250000106');
  expect((await agentTransfersPage.submit('Nhận lại')).status()).toBe(201);
  await expect(agentTransfersPage.held(agentCode)).toContainText('250000103 → 250000104');
  await expect(agentTransfersPage.transfer(`NL-${runTag}`)).toContainText('Nhận lại từ đại lý');

  await shell.navigateViaSidebar('temporary-declarations');
  await expect(declarationsPage.row(tplCode)).toContainText(agentCode);
  await declarationsPage.findSerial('250000103');
  await expect(declarationsPage.match(tplCode)).toContainText('Đại lý đang giữ');
  await expect(declarationsPage.match(tplCode)).toContainText(agentCode);
  await declarationsPage.cancelDeclarationButton(tplCode).click();
  await declarationsPage.reasonInput.fill('Nhầm số seri');
  expect((await declarationsPage.submitCancellation()).status()).toBe(204);

  await shell.navigateViaSidebar('stock');
  await stockPage.filterByTemplate(tplCode);
  await expect(stockPage.holdingRow('250000101', '250000104', tplCode)).toContainText(agentCode);
  await expect(stockPage.holdingRow('250000105', '250000110', tplCode)).toContainText('AVAILABLE');
});
