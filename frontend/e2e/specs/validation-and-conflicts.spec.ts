import { expect, test } from '../fixtures';

const CONFLICT_HEADING = 'Xung đột dữ liệu nghiệp vụ (409)';

test.describe('Backend 400/409 error contracts and mutation locks', () => {
  test('blocks invalid create/edit forms client-side, surfaces 409 conflicts, enforces post-print and retirement locks', async ({
    shell,
    templatesPage,
    batchesPage,
    receiptsPage,
    runTag,
    trackTemplate,
    page,
  }) => {
    test.setTimeout(90_000);
    const val1Code = `VAL1-${runTag}`;
    const val2Code = `VAL2-${runTag}`;
    const branchCode = `BR-${runTag}`;
    const branchReceiptCode = `PNBR-${runTag}`;

    await shell.gotoRoute('templates');

    // 1. Empty create is blocked client-side (zod): required fields flag before any request
    await templatesPage.openCreate();
    await templatesPage.submitExpectingFieldErrors('Tạo mẫu ấn chỉ');
    await expect(templatesPage.fieldByLabel('Mã mẫu ấn chỉ *')).toHaveAttribute('data-invalid', 'true');
    await expect(templatesPage.fieldError('Mã mẫu ấn chỉ *')).toBeVisible();
    await templatesPage.cancel();

    // 2. Create valid SERIALIZED template using schema #6 (AC-00001)
    const val1Id = await templatesPage.createTemplate({
      code: val1Code,
      version: 1,
      name: `Mẫu kiểm tra ${runTag}`,
      promulgationDecision: 'QĐ-VAL-01',
      trackingMode: 'SERIALIZED',
      serialSchemaLabel: /#6 PREFIXED \(AC-00001\)/,
      distributionUnitLabel: 'Quyển',
      managementUnitLabel: 'Tờ',
    });
    trackTemplate(val1Id);

    // 3. Clearing a required field on edit is caught client-side (zod) before the PUT
    await templatesPage.doubleClickRow(val1Code);
    await templatesPage.input('Mã mẫu ấn chỉ *').fill('');
    await templatesPage.submitExpectingFieldErrors('Lưu thay đổi');
    await expect(templatesPage.fieldByLabel('Mã mẫu ấn chỉ *')).toHaveAttribute('data-invalid', 'true');
    await expect(templatesPage.fieldError('Mã mẫu ấn chỉ *')).toBeVisible();
    await templatesPage.cancel();

    // Edit happy path: PUT 204 and the list refreshes with the new name
    const renamed = `Mẫu kiểm tra (sửa) ${runTag}`;
    expect((await templatesPage.edit(val1Code, { 'Tên mẫu ấn chỉ *': renamed })).status()).toBe(204);
    await expect(templatesPage.rowByCode(val1Code)).toContainText(renamed);

    // 4a. 409 when reusing code + version of an existing template (inputs preserved)
    await templatesPage.openCreate();
    await templatesPage.fillForm({
      code: val1Code,
      version: 1,
      name: 'Trùng mã và phiên bản',
      promulgationDecision: 'QĐ-VAL-02',
      trackingMode: 'QUANTITY',
    });
    expect((await templatesPage.create()).status()).toBe(409);
    await expect(templatesPage.apiErrorBanner).toContainText(CONFLICT_HEADING);
    await expect(templatesPage.apiErrorBanner).toContainText('already in use');
    await templatesPage.cancel();

    // 4b. 409 when reusing an active template's serial_schema_id (inputs preserved)
    await templatesPage.openCreate();
    await templatesPage.fillForm({
      code: val2Code,
      version: 1,
      name: 'Trùng serial schema',
      promulgationDecision: 'QĐ-VAL-02',
      trackingMode: 'SERIALIZED',
      serialSchemaLabel: /#6 PREFIXED \(AC-00001\)/,
    });
    expect((await templatesPage.create()).status()).toBe(409);
    await expect(templatesPage.apiErrorBanner).toContainText(CONFLICT_HEADING);
    await expect(templatesPage.apiErrorBanner).toContainText('already used by an active');
    await expect(templatesPage.input('Mã mẫu ấn chỉ *')).toHaveValue(val2Code);
    await templatesPage.cancel();

    // 5. Print Batch for VAL1 -> overlapping range 409 -> invalid currency blocked client-side (zod)
    await shell.navigateViaSidebar('print-batches');
    const batchId = await batchesPage.createBatch({
      templateCode: val1Code,
      quantity: 10,
      unitLabel: 'Quyển',
      unitCost: 2000,
      currency: 'VND',
      serialFrom: 'AC-00001',
      serialTo: 'AC-00100',
    });

    await batchesPage.openCreate();
    await batchesPage.fillForm({
      templateCode: val1Code,
      quantity: 10,
      unitLabel: 'Quyển',
      unitCost: 2000,
      currency: 'VND',
      serialFrom: 'AC-00050',
      serialTo: 'AC-00150',
    });
    expect((await batchesPage.create()).status()).toBe(409);
    await expect(batchesPage.apiErrorBanner).toContainText(CONFLICT_HEADING);
    await expect(batchesPage.apiErrorBanner).toContainText('overlaps another print batch');
    await expect(batchesPage.input('Từ seri *')).toHaveValue('AC-00050');
    await batchesPage.cancel();

    await batchesPage.rowById(batchId).dblclick();
    await batchesPage.input('Tiền tệ (3 ký tự) *').fill('VN');
    await batchesPage.submitExpectingFieldErrors('Lưu lô in');
    await expect(batchesPage.fieldByLabel('Tiền tệ (3 ký tự) *')).toHaveAttribute('data-invalid', 'true');
    await expect(batchesPage.fieldError('Tiền tệ (3 ký tự) *')).toBeVisible();
    await batchesPage.cancel();

    // Edit happy path: PUT 204
    expect((await batchesPage.edit(batchId, { 'Đơn giá in *': '2500' })).status()).toBe(204);
    await expect(batchesPage.rowById(batchId)).toContainText('2.500');

    // Delete an unreferenced batch via the AlertDialog -> 204, row gone
    const spareBatchId = await batchesPage.createBatch({
      templateCode: val1Code,
      quantity: 10,
      unitLabel: 'Quyển',
      unitCost: 2000,
      currency: 'VND',
      serialFrom: 'AC-00101',
      serialTo: 'AC-00200',
    });
    expect((await batchesPage.delete(spareBatchId)).status()).toBe(204);
    await expect(batchesPage.rowById(spareBatchId)).toHaveCount(0);

    // Post-print lock on Template edit
    await shell.navigateViaSidebar('templates');
    await templatesPage.doubleClickRow(val1Code);
    await expect(page.getByTestId('tpl-tracking-mode')).toBeDisabled();
    await expect(page.getByTestId('tpl-serial-schema')).toBeDisabled();
    await templatesPage.cancel();

    // 6. BRANCH_LOCKED 409 on Stock Receipt for a non-owner custodian; nothing is persisted
    const branchId = await templatesPage.createTemplate({
      code: branchCode,
      version: 1,
      name: `Mẫu chi nhánh An Giang ${runTag}`,
      promulgationDecision: 'QĐ-BR-01',
      ownershipScope: 'BRANCH_LOCKED',
      ownerUnitLabel: 'BM An Giang (#2)',
      trackingMode: 'QUANTITY',
      distributionUnitLabel: 'Tờ',
      managementUnitLabel: 'Tờ',
    });
    trackTemplate(branchId);

    await shell.navigateViaSidebar('receipts');
    await receiptsPage.openCreate();
    await receiptsPage.fillReceiptForm({
      code: branchReceiptCode,
      receivingCustodianLabel: /Kho TSC \(#1\)/,
      lines: [{ templateCode: branchCode, quantity: 10, unitPrice: 1000 }],
    });
    await expect(page.getByTestId('branch-lock-warning-0')).toBeVisible();
    expect((await receiptsPage.submit()).status()).toBe(409);
    await expect(receiptsPage.apiErrorBanner).toContainText(CONFLICT_HEADING);
    await expect(receiptsPage.apiErrorBanner).toContainText('owner unit');
    await expect(receiptsPage.input('Mã phiếu nhập *')).toHaveValue(branchReceiptCode);
    await receiptsPage.cancel();
    await expect(receiptsPage.receiptRow(branchReceiptCode)).toHaveCount(0);

    // 7. Retire BRANCH_LOCKED template -> read-only inspect & excluded from create dropdowns
    await shell.navigateViaSidebar('templates');
    await templatesPage.retireTemplate(branchCode);
    await expect(templatesPage.rowByCode(branchCode)).toContainText('RETIRED');

    await templatesPage.doubleClickRow(branchCode);
    await expect(page.getByRole('button', { name: 'Lưu thay đổi' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Đóng' }).click();

    await shell.navigateViaSidebar('receipts');
    await receiptsPage.openCreate();
    await receiptsPage.input('Mẫu ấn chỉ dòng 1').click();
    await expect(page.getByRole('option', { name: new RegExp(branchCode) })).toHaveCount(0);
    await receiptsPage.cancel();
  });
});
