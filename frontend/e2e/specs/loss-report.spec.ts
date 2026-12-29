import { expect, test } from '../fixtures';
import { AN_GIANG, BOOK, HEADQUARTERS, SHEET, serialSchema } from '../support/reference';

test('loss and damage: the branch reports -> the superior decides -> stock changes', async ({
  shell,
  api,
  lossReportsPage,
  stockPage,
  runTag,
  trackTemplate,
}) => {
  test.setTimeout(120_000);
  const tplCode = `MH-MAU-${runTag}`;
  const lost = `Mất khi lưu kho ${runTag}`;
  const damaged = `Hỏng khi vận chuyển ${runTag}`;

  const templateId = await api.createTemplate({
    code: tplCode,
    version: 1,
    name: `Mẫu mất hỏng ${runTag}`,
    promulgationDecision: 'QĐ-MH-01',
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
  const line = { templateId, packagingUnitId: SHEET.id, quantity: 10, serialFrom: '250000201', serialTo: '250000210' };
  await api.receiveStock({ receivingCustodianId: HEADQUARTERS.id, receivedOn: '2026-01-15', lines: [{ ...line, unitPrice: 500 }] });
  const { id: allocationId } = await api.allocateStock({ fromCustodianId: HEADQUARTERS.id, toCustodianId: AN_GIANG.id, allocatedOn: '2026-01-16', lines: [line] });
  await api.confirmAllocation(allocationId, AN_GIANG.id);

  await shell.gotoRoute('loss-reports');
  await shell.switchCustodian(AN_GIANG.shortLabel);
  for (const { kind, reason, from, to } of [
    { kind: 'Mất', reason: lost, from: '250000202', to: '250000203' },
    { kind: 'Hỏng', reason: damaged, from: '250000209', to: '250000210' },
  ]) {
    await lossReportsPage.createButton.click();
    await lossReportsPage.chooseKind(kind);
    await lossReportsPage.chooseTemplate(tplCode);
    await lossReportsPage.serialFromInput.fill(from);
    await lossReportsPage.serialToInput.fill(to);
    await lossReportsPage.reasonInput.fill(reason);
    expect((await lossReportsPage.submit()).status()).toBe(201);
    await expect(lossReportsPage.dialog).toBeHidden();
    await expect(lossReportsPage.row(reason)).toContainText('Chờ duyệt');
    await expect(lossReportsPage.approveButton(reason)).toHaveCount(0);
  }

  await shell.switchCustodian(HEADQUARTERS.shortLabel);
  await lossReportsPage.approveButton(lost).click();
  expect((await lossReportsPage.confirmApproval()).status()).toBe(204);
  await expect(lossReportsPage.row(lost)).toContainText('Đã duyệt');
  await lossReportsPage.rejectButton(damaged).click();
  await lossReportsPage.reasonInput.fill('Ảnh không rõ');
  expect((await lossReportsPage.confirmRejection()).status()).toBe(204);
  await expect(lossReportsPage.row(damaged)).toContainText('Ảnh không rõ');

  await shell.navigateViaSidebar('stock');
  await shell.switchCustodian(AN_GIANG.shortLabel);
  await stockPage.filterByTemplate(tplCode);
  await expect(stockPage.holdingRow('250000202', '250000203', tplCode)).toContainText('Mất');
  await expect(stockPage.holdingRow('250000204', '250000210', tplCode)).toContainText('Khả dụng');
});
