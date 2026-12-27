import { expect, test } from '../fixtures';
import { API_BASE, idFromEnvelope } from '../pages/base.page';
import { AN_GIANG, BOOK, HEADQUARTERS, SHEET, serialSchema } from '../support/reference';

const HQ = HEADQUARTERS.shortLabel;
const BRANCH = AN_GIANG.shortLabel;

test('adjustment: correct a pending allocation -> stale confirmation refused -> confirm the new figures', async ({
  shell,
  api,
  allocationsPage,
  stockPage,
  runTag,
  trackTemplate,
}) => {
  test.setTimeout(120_000);
  const tplCode = `DC-MAU-${runTag}`;
  const code = `CPDC-${runTag}`;

  const templateId = await api.createTemplate({
    code: tplCode,
    version: 1,
    name: `Mẫu điều chỉnh ${runTag}`,
    promulgationDecision: 'QĐ-DC-01',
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
      code: `PNDC-${runTag}`,
      receivingCustodianId: HEADQUARTERS.id,
      receivedOn: '2026-01-15',
      lines: [{ ...line, quantity: 100, unitPrice: 500, serialTo: '250000100' }],
    },
    201,
  );
  const allocation = await api.post(
    `${API_BASE}/custody/allocations`,
    {
      code,
      fromCustodianId: HEADQUARTERS.id,
      toCustodianId: AN_GIANG.id,
      allocatedOn: '2026-01-16',
      receivingAgentCode: 'DL-CU',
      lines: [{ ...line, quantity: 40, serialTo: '250000040' }],
    },
    201,
  );
  const allocationId = idFromEnvelope(await allocation.json());

  await shell.gotoRoute('allocations');
  await shell.switchCustodian(HQ);
  await allocationsPage.openAdjust(code);
  await expect(allocationsPage.fromCustodianSelect).toBeDisabled();
  await expect(allocationsPage.serialFromInput).toHaveValue('250000001');
  await expect(allocationsPage.serialToInput).toHaveValue('250000040');
  await allocationsPage.quantityInput.fill('20');
  await allocationsPage.serialFromInput.fill('250000011');
  await allocationsPage.serialToInput.fill('250000030');
  await allocationsPage.receivingAgentInput.fill('DL-MOI');
  await allocationsPage.saveAdjustButton.click();
  await expect(allocationsPage.adjustReasonError).toBeVisible();
  await allocationsPage.adjustReasonInput.fill('Đại lý chỉ nhận 20 tờ');
  expect((await allocationsPage.submitAdjust()).status()).toBe(204);

  const row = allocationsPage.allocationRow(code);
  await expect(row).toContainText('DL-MOI');
  await expect(row).toContainText('Đã điều chỉnh 1 lần');
  await allocationsPage.expandAllocation(code);
  await expect(allocationsPage.adjustments).toHaveCount(1);
  await expect(allocationsPage.adjustments).toContainText('Đại lý chỉ nhận 20 tờ');
  await expect(allocationsPage.adjustments).toContainText('đại lý DL-CU');
  await expect(allocationsPage.adjustments).toContainText('250000001 → 250000040');

  await shell.navigateViaSidebar('stock');
  await stockPage.filterByTemplate(tplCode);
  await expect(stockPage.holdingRows).toHaveCount(3);
  await expect(stockPage.holdingRow('250000001', '250000010', tplCode)).toContainText('AVAILABLE');
  await expect(stockPage.holdingRow('250000011', '250000030', tplCode)).toContainText('IN_TRANSIT');
  await expect(stockPage.holdingRow('250000031', '250000100', tplCode)).toContainText('AVAILABLE');

  await shell.navigateViaSidebar('allocations');
  await shell.switchCustodian(BRANCH);
  await allocationsPage.selectTab('pending');
  await expect(allocationsPage.adjustButton(code)).toHaveCount(0);
  await allocationsPage.confirmButton(code).click();
  await expect(allocationsPage.dialog).toContainText('1 lần — Đại lý chỉ nhận 20 tờ');
  await expect(allocationsPage.dialog).toContainText('250000011 → 250000030');
  await api.post(
    `${API_BASE}/custody/allocations/${allocationId}/adjust`,
    {
      actingCustodianId: HEADQUARTERS.id,
      toCustodianId: AN_GIANG.id,
      reason: 'Đếm lại còn 15 tờ',
      receivingAgentCode: 'DL-MOI',
      lines: [{ ...line, quantity: 15, serialFrom: '250000011', serialTo: '250000025' }],
    },
    204,
  );
  const stale = await allocationsPage.submitStaleConfirmation();
  expect(stale.status()).toBe(409);
  await expect(allocationsPage.apiErrorBanner).toBeVisible();
  await allocationsPage.cancel();

  await expect(row).toContainText('Đã điều chỉnh 2 lần');
  await allocationsPage.confirmAllocation(code);
  await expect(row).toHaveCount(0);
  await shell.navigateViaSidebar('stock');
  await stockPage.filterByTemplate(tplCode);
  await expect(stockPage.holdingRows).toHaveCount(1);
  await expect(stockPage.holdingRow('250000011', '250000025', tplCode)).toContainText('AVAILABLE');

  await shell.navigateViaSidebar('allocations');
  await shell.switchCustodian(HQ);
  await allocationsPage.selectTab('all');
  await expect(row).toContainText('CONFIRMED');
  await expect(allocationsPage.adjustButton(code)).toHaveCount(0);
});
