import { expect, test } from '../fixtures';
import { API_BASE, idFromEnvelope } from '../pages/base.page';
import { AN_GIANG, BOOK, HEADQUARTERS, SHEET, serialSchema } from '../support/reference';

const HQ = HEADQUARTERS.shortLabel;
const BRANCH = AN_GIANG.shortLabel;

test('temporary declaration: find a serial -> declare it sold -> cancel', async ({
  shell,
  api,
  declarationsPage,
  stockPage,
  runTag,
  trackTemplate,
}) => {
  test.setTimeout(120_000);
  const tplCode = `PS-MAU-${runTag}`;

  const templateId = await api.createTemplate({
    code: tplCode,
    version: 1,
    name: `Mẫu phát sinh ${runTag}`,
    promulgationDecision: 'QĐ-PS-01',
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
  const line = { templateId, packagingUnitId: SHEET.id, quantity: 10, serialFrom: '250000101', serialTo: '250000110' };
  await api.post(
    `${API_BASE}/custody/stock-receipts`,
    { code: `PN-${runTag}`, receivingCustodianId: HEADQUARTERS.id, receivedOn: '2026-01-15', lines: [{ ...line, unitPrice: 500 }] },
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

  await shell.gotoRoute('temporary-declarations');
  await shell.switchCustodian(BRANCH);
  await declarationsPage.findSerial('250000105');
  const match = declarationsPage.match(tplCode);
  await expect(match).toContainText(AN_GIANG.shortLabel);
  await expect(match).toContainText('Khả dụng');
  await expect(match.getByRole('button', { name: 'Khai báo đã bán' })).toBeVisible();

  await shell.switchCustodian(HQ);
  await match.getByRole('button', { name: 'Khai báo đã bán' }).click();
  await expect(declarationsPage.input('Từ seri dòng 1')).toHaveValue('250000105');
  await declarationsPage.input('Đến seri dòng 1').fill('250000111');
  expect((await declarationsPage.submit()).status()).toBe(409);
  await expect(declarationsPage.apiErrorBanner).toBeVisible();
  await declarationsPage.input('Đến seri dòng 1').fill('');
  await declarationsPage.input('Giờ phát hành *').fill('');
  await declarationsPage.submitExpectingFieldErrors('Khai báo đã bán');
  await expect(declarationsPage.fieldError('Giờ phát hành')).toBeVisible();
  await declarationsPage.input('Giờ phát hành *').fill('00:00');
  expect((await declarationsPage.submit()).status()).toBe(201);
  await expect(declarationsPage.dialog).toBeHidden();
  await expect(match).toContainText('Đã phát hành');
  await expect(match).toContainText('Điện thoại');
  await expect(declarationsPage.row(tplCode)).toContainText('250000105');

  await shell.navigateViaSidebar('stock');
  await shell.switchCustodian(BRANCH);
  await stockPage.filterByTemplate(tplCode);
  await expect(stockPage.holdingRow('250000105', '250000105', tplCode)).toContainText('ISSUED');
  await expect(stockPage.holdingRow('250000101', '250000104', tplCode)).toContainText('AVAILABLE');

  await shell.navigateViaSidebar('temporary-declarations');
  await expect(declarationsPage.row(tplCode).getByRole('button', { name: 'Hủy khai báo' })).toHaveCount(0);
  await shell.switchCustodian(HQ);
  await declarationsPage.row(tplCode).getByRole('button', { name: 'Hủy khai báo' }).click();
  await declarationsPage.input('Lý do *').fill('Nhầm số seri');
  expect((await declarationsPage.clickForResponse('Hủy khai báo', 'POST', '/cancel')).status()).toBe(204);
  await expect(declarationsPage.row(tplCode)).toContainText('Đã hủy');
  await expect(declarationsPage.row(tplCode)).toContainText('Nhầm số seri');
  await declarationsPage.findSerial('250000105');
  await expect(match).toContainText('Khả dụng');
});
