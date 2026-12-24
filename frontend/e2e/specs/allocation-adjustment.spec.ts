import { expect, test } from '../fixtures';
import { API_BASE, idFromEnvelope } from '../pages/base.page';

const HQ = /Kho TSC \(#1\)/;
const BRANCH = /BM An Giang \(#2\)/;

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

  // #1 holds 1–100 and has allocated 1–40 to #2
  const templateId = await api.createTemplate({
    code: tplCode,
    version: 1,
    name: `Mẫu điều chỉnh ${runTag}`,
    promulgationDecision: 'QĐ-DC-01',
    approvedAt: '2026-01-10',
    ownershipScope: 'HQ_SHARED',
    distributionUnitId: 1,
    managementUnitId: 3,
    trackingMode: 'SERIALIZED',
    serialSchemaId: 1,
    plyCount: 1,
    contentMode: 'WITH_CONTENT',
  });
  trackTemplate(templateId);
  const line = { templateId, packagingUnitId: 3, serialFrom: '250000001' };
  await api.post(
    `${API_BASE}/custody/stock-receipts`,
    {
      code: `PNDC-${runTag}`,
      receivingCustodianId: 1,
      receivedOn: '2026-01-15',
      lines: [{ ...line, quantity: 100, unitPrice: 500, serialTo: '250000100' }],
    },
    201,
  );
  const allocation = await api.post(
    `${API_BASE}/custody/allocations`,
    {
      code,
      fromCustodianId: 1,
      toCustodianId: 2,
      allocatedOn: '2026-01-16',
      receivingAgentCode: 'DL-CU',
      lines: [{ ...line, quantity: 40, serialTo: '250000040' }],
    },
    201,
  );
  const allocationId = idFromEnvelope(await allocation.json());

  // 1. #1 corrects the serials and the agent; a reason is required
  await shell.gotoRoute('allocations');
  await shell.switchCustodian(HQ);
  await allocationsPage.openAdjust(code);
  await expect(allocationsPage.input('Đơn vị cấp')).toBeDisabled();
  await expect(allocationsPage.input('Từ seri dòng 1')).toHaveValue('250000001');
  await expect(allocationsPage.input('Đến seri dòng 1')).toHaveValue('250000040');
  await allocationsPage.input('Số lượng dòng 1').fill('20');
  await allocationsPage.input('Từ seri dòng 1').fill('250000011');
  await allocationsPage.input('Đến seri dòng 1').fill('250000030');
  await allocationsPage.input('Mã đại lý nhận').fill('DL-MOI');
  await allocationsPage.submitExpectingFieldErrors('Lưu điều chỉnh');
  await expect(allocationsPage.fieldError('Lý do điều chỉnh')).toBeVisible();
  await allocationsPage.input('Lý do điều chỉnh *').fill('Đại lý chỉ nhận 20 tờ');
  expect((await allocationsPage.submitAdjust()).status()).toBe(204);

  // The row shows the new content and keeps the old one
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

  // 2. #2 has the confirm dialog open while #1 adjusts again
  await shell.navigateViaSidebar('allocations');
  await shell.switchCustodian(BRANCH);
  await allocationsPage.selectTab('pending');
  await expect(row.getByRole('button', { name: 'Điều chỉnh' })).toHaveCount(0);
  await row.getByRole('button', { name: 'Xác nhận nhận' }).click();
  await expect(allocationsPage.dialog).toContainText('1 lần — Đại lý chỉ nhận 20 tờ');
  await expect(allocationsPage.dialog).toContainText('250000011 → 250000030');
  await api.post(
    `${API_BASE}/custody/allocations/${allocationId}/adjust`,
    {
      actingCustodianId: 1,
      toCustodianId: 2,
      reason: 'Đếm lại còn 15 tờ',
      receivingAgentCode: 'DL-MOI',
      lines: [{ ...line, quantity: 15, serialFrom: '250000011', serialTo: '250000025' }],
    },
    204,
  );
  const stale = await allocationsPage.clickForResponse('Xác nhận đã nhận', 'POST', '/confirm');
  expect(stale.status()).toBe(409);
  await expect(allocationsPage.apiErrorBanner).toBeVisible();
  await allocationsPage.cancel();

  // 3. The list has refreshed, so confirming again shows and accepts the new figures
  await expect(row).toContainText('Đã điều chỉnh 2 lần');
  await allocationsPage.confirmAllocation(code);
  await expect(row).toHaveCount(0);
  await shell.navigateViaSidebar('stock');
  await stockPage.filterByTemplate(tplCode);
  await expect(stockPage.holdingRows).toHaveCount(1);
  await expect(stockPage.holdingRow('250000011', '250000025', tplCode)).toContainText('AVAILABLE');

  // 4. A confirmed allocation can no longer be adjusted
  await shell.navigateViaSidebar('allocations');
  await shell.switchCustodian(HQ);
  await allocationsPage.selectTab('all');
  await expect(row).toContainText('CONFIRMED');
  await expect(row.getByRole('button', { name: 'Điều chỉnh' })).toHaveCount(0);
});
