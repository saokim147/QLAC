import { format } from 'date-fns';
import { expect, test } from '../fixtures';
import { AN_GIANG, BOOK, HEADQUARTERS, SHEET, serialSchema } from '../support/reference';

const CONFLICT_HEADING = 'Xung đột dữ liệu';

test.describe('Backend 400/409 error contracts and mutation locks', () => {
  test('blocks invalid create/edit forms client-side, surfaces 409 conflicts, enforces post-print and retirement locks', async ({
    shell,
    templatesPage,
    batchesPage,
    receiptsPage,
    runTag,
    trackTemplate,
    api,
  }) => {
    test.setTimeout(90_000);
    const val1Code = `VAL1-${runTag}`;
    const val2Code = `VAL2-${runTag}`;
    const branchCode = `BR-${runTag}`;

    await shell.gotoRoute('templates');

    await templatesPage.openCreate();
    await templatesPage.createSubmitButton.click();
    await expect(templatesPage.codeField).toHaveAttribute('data-invalid', 'true');
    await expect(templatesPage.codeError).toBeVisible();
    await templatesPage.cancel();

    const val1Id = await templatesPage.createTemplate({
      code: val1Code,
      version: 1,
      name: `Mẫu kiểm tra ${runTag}`,
      promulgationDecision: 'QĐ-VAL-01',
      trackingMode: 'SERIALIZED',
      serialSchemaLabel: serialSchema('AC-').example,
      distributionUnitLabel: 'Quyển',
      managementUnitLabel: 'Tờ',
    });
    trackTemplate(val1Id);

    await templatesPage.doubleClickRow(val1Code);
    await templatesPage.codeInput.fill('');
    await templatesPage.saveChangesButton.click();
    await expect(templatesPage.codeField).toHaveAttribute('data-invalid', 'true');
    await expect(templatesPage.codeError).toBeVisible();
    await templatesPage.cancel();

    const renamed = `Mẫu kiểm tra (sửa) ${runTag}`;
    expect((await templatesPage.rename(val1Code, renamed)).status()).toBe(204);
    await expect(templatesPage.rowByCode(val1Code)).toContainText(renamed);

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
    await expect(templatesPage.codeInput).toHaveValue(val1Code);
    await templatesPage.cancel();

    await templatesPage.openCreate();
    await templatesPage.serialSchemaSelect.click();
    await expect(templatesPage.option(serialSchema('BM-').example)).toBeVisible();
    await expect(templatesPage.option(serialSchema('AC-').example)).toHaveCount(0);
    await templatesPage.option(serialSchema('BM-').example).click();
    await templatesPage.cancel();

    expect(
      await api.createTemplateStatus({
        code: val2Code,
        version: 1,
        name: 'Trùng serial schema',
        promulgationDecision: 'QĐ-VAL-02',
        approvedAt: '2026-01-01',
        distributionUnitId: BOOK.id,
        managementUnitId: SHEET.id,
        ownershipScope: 'HQ_SHARED',
        trackingMode: 'SERIALIZED',
        serialSchemaId: serialSchema('AC-').id,
        plyCount: 2,
        contentMode: 'WITH_CONTENT',
      }),
    ).toBe(409);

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
    await expect(batchesPage.serialFromInput).toHaveValue('AC-00050');
    await batchesPage.cancel();

    await batchesPage.rowById(batchId).dblclick();
    await batchesPage.currencyInput.fill('VN');
    await batchesPage.saveButton.click();
    await expect(batchesPage.currencyField).toHaveAttribute('data-invalid', 'true');
    await expect(batchesPage.currencyError).toBeVisible();
    await batchesPage.cancel();

    expect((await batchesPage.changeUnitCost(batchId, 2500)).status()).toBe(204);
    await expect(batchesPage.rowById(batchId)).toContainText('2.500');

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

    await shell.navigateViaSidebar('templates');
    await templatesPage.doubleClickRow(val1Code);
    await expect(templatesPage.trackingModeSelect).toBeDisabled();
    await expect(templatesPage.serialSchemaSelect).toBeDisabled();
    await templatesPage.cancel();

    const branchId = await templatesPage.createTemplate({
      code: branchCode,
      version: 1,
      name: `Mẫu chi nhánh An Giang ${runTag}`,
      promulgationDecision: 'QĐ-BR-01',
      ownershipScope: 'BRANCH_LOCKED',
      ownerUnitLabel: AN_GIANG.shortLabel,
      trackingMode: 'QUANTITY',
      distributionUnitLabel: 'Tờ',
      managementUnitLabel: 'Tờ',
    });
    trackTemplate(branchId);
    const branchBatchId = await api.recordPrintBatch({
      templateId: branchId,
      printerId: await api.firstActivePrinterId(),
      printedOn: format(new Date(), 'yyyy-MM-dd'),
      quantity: 10,
      quantityUnitId: SHEET.id,
      unitCost: 1000,
      currency: 'VND',
    });

    await shell.navigateViaSidebar('receipts');
    await receiptsPage.openCreate();
    await receiptsPage.fillReceiptForm({
      receivingCustodianLabel: HEADQUARTERS.shortLabel,
      lines: [{ printBatchId: branchBatchId }],
    });
    await expect(receiptsPage.branchLockWarning(0)).toBeVisible();
    expect((await receiptsPage.submit()).status()).toBe(409);
    await expect(receiptsPage.apiErrorBanner).toContainText(CONFLICT_HEADING);
    await expect(receiptsPage.apiErrorBanner).toContainText('owner unit');
    await expect(receiptsPage.quantityInput).toHaveValue('10');
    await receiptsPage.cancel();

    await shell.navigateViaSidebar('templates');
    await templatesPage.retireTemplate(branchCode);
    await expect(templatesPage.rowByCode(branchCode)).toContainText('Đã ngưng');

    await templatesPage.doubleClickRow(branchCode);
    await expect(templatesPage.saveChangesButton).toHaveCount(0);
    await templatesPage.closeButton.click();

    await shell.navigateViaSidebar('receipts');
    await receiptsPage.openCreate();
    await receiptsPage.templateSelect.click();
    await expect(receiptsPage.option(new RegExp(branchCode))).toHaveCount(0);
    await receiptsPage.templateSelect.press('Escape');
    await expect(receiptsPage.options).toHaveCount(0);
    await receiptsPage.cancel();
  });
});
