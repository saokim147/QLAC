import { expect, test } from '../fixtures';
import { API_BASE, idFromEnvelope } from '../pages/base.page';
import { AN_GIANG, BOOK, HEADQUARTERS, SHEET, serialSchema } from '../support/reference';

const HQ = HEADQUARTERS.shortLabel;
const BRANCH = AN_GIANG.shortLabel;

test('recall: request -> short return -> sent back -> full return -> confirm', async ({
  shell,
  api,
  recallsPage,
  stockPage,
  runTag,
  trackTemplate,
}) => {
  test.setTimeout(120_000);
  const tplCode = `TH-MAU-${runTag}`;
  const code = `TH-${runTag}`;

  const templateId = await api.createTemplate({
    code: tplCode,
    version: 1,
    name: `Mẫu thu hồi ${runTag}`,
    promulgationDecision: 'QĐ-TH-01',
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
  const line = { templateId, packagingUnitId: SHEET.id, serialFrom: '250000001' };
  await api.post(
    `${API_BASE}/custody/stock-receipts`,
    {
      code: `PN-${runTag}`,
      receivingCustodianId: HEADQUARTERS.id,
      receivedOn: '2026-01-15',
      lines: [{ ...line, quantity: 100, unitPrice: 500, serialTo: '250000100' }],
    },
    201,
  );
  const allocation = await api.post(
    `${API_BASE}/custody/allocations`,
    {
      code: `CP-${runTag}`,
      fromCustodianId: HEADQUARTERS.id,
      toCustodianId: AN_GIANG.id,
      allocatedOn: '2026-01-16',
      lines: [{ ...line, quantity: 40, serialTo: '250000040' }],
    },
    201,
  );
  await api.post(
    `${API_BASE}/custody/allocations/${idFromEnvelope(await allocation.json())}/confirm`,
    { confirmedByCustodianId: AN_GIANG.id },
    204,
  );

  await shell.gotoRoute('recalls');
  await shell.switchCustodian(HQ);
  const created = await recallsPage.create({
    code,
    fromLabel: BRANCH,
    templateCode: tplCode,
    quantity: 30,
    reason: 'Điều chuyển tồn',
  });
  expect(created.status()).toBe(201);
  await expect(recallsPage.row(code)).toContainText('Chờ trả');
  await expect(recallsPage.row(code).getByRole('button', { name: 'Hủy phiếu' })).toBeVisible();
  await expect(recallsPage.row(code).getByRole('button', { name: 'Trả ấn chỉ' })).toHaveCount(0);

  await shell.switchCustodian(BRANCH);
  await recallsPage.pendingTab.click();
  await expect(recallsPage.row(code)).toBeVisible();
  await expect(shell.pendingRecallBadge).toHaveText(String(await recallsPage.rows.count()));
  await recallsPage.openStep(code, 'Trả ấn chỉ');
  await recallsPage.dialog.getByRole('button', { name: /250000001 → 250000040/ }).click();
  await expect(recallsPage.input('Từ seri dòng 1')).toHaveValue('250000001');
  await expect(recallsPage.input('Đến seri dòng 1')).toHaveValue('250000030');
  await recallsPage.input('Đến seri dòng 1').fill('250000020');
  await recallsPage.submitExpectingFieldErrors('Trả ấn chỉ');
  await expect(recallsPage.fieldError('Lý do trả thiếu')).toBeVisible();
  await recallsPage.input('Lý do trả thiếu *').fill('Còn đang kiểm đếm');
  expect((await recallsPage.submitReturn()).status()).toBe(204);
  await expect(recallsPage.row(code)).toHaveCount(0);

  await shell.navigateViaSidebar('stock');
  await stockPage.filterByTemplate(tplCode);
  const locked = stockPage.holdingRow('250000001', '250000020', tplCode);
  await expect(locked).toContainText('IN_TRANSIT');
  await expect(locked).toContainText('Thu hồi #');

  await shell.navigateViaSidebar('recalls');
  await shell.switchCustodian(HQ);
  await recallsPage.openStep(code, 'Trả lại phiếu');
  await recallsPage.input('Lý do *').fill('Thiếu 10 tờ so với bảng kê');
  expect((await recallsPage.clickForResponse('Trả lại phiếu', 'POST', '/send-back')).status()).toBe(204);
  await expect(recallsPage.row(code)).toContainText('Chờ trả');

  await shell.switchCustodian(BRANCH);
  await recallsPage.openStep(code, 'Trả ấn chỉ');
  await expect(recallsPage.dialog).toContainText('Thiếu 10 tờ so với bảng kê');
  await recallsPage.dialog.getByRole('button', { name: /250000001 → 250000040/ }).click();
  await expect(recallsPage.input('Lý do trả thiếu *')).toHaveCount(0);
  expect((await recallsPage.submitReturn()).status()).toBe(204);

  await shell.switchCustodian(HQ);
  await recallsPage.openStep(code, 'Xác nhận nhận');
  expect((await recallsPage.clickForResponse('Xác nhận đã nhận', 'POST', '/confirm')).status()).toBe(204);
  await expect(recallsPage.row(code)).toContainText('Hoàn tất');
  await recallsPage.expand(code);
  await expect(recallsPage.returnAttempts).toHaveCount(2);
  const csv = await recallsPage.exportCsv();
  expect(csv.hasUtf8Bom).toBe(true);
  expect(csv.text.split('\r\n').find((row) => row.startsWith(`${code},`))).toContain(
    '30,30,seri,250000001 → 250000030',
  );

  await shell.navigateViaSidebar('stock');
  await stockPage.filterByTemplate(tplCode);
  await expect(stockPage.holdingRows).toHaveCount(2);
  await expect(stockPage.holdingRow('250000001', '250000030', tplCode)).toContainText('AVAILABLE');
});
