import { expect, test } from '../fixtures';
import { BOOK, HEADQUARTERS, SHEET, serialSchema } from '../support/reference';

test('receives a print batch in two parts, suggests the remaining serials and creates the receipt codes', async ({
  api,
  shell,
  batchesPage,
  receiptsPage,
  runTag,
  trackTemplate,
}) => {
  test.setTimeout(90_000);
  const templateId = await api.createTemplate({
    code: `LI-MAU-${runTag}`,
    version: 1,
    name: `Mẫu nhập từng phần ${runTag}`,
    promulgationDecision: 'QĐ-LI-01',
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
  const printBatchId = await api.recordPrintBatch({
    templateId,
    printerId: await api.firstActivePrinterId(),
    printedOn: '2026-01-15',
    quantity: 100,
    quantityUnitId: SHEET.id,
    unitCost: 500,
    currency: 'VND',
    serialFrom: '250000001',
    serialTo: '250000100',
  });

  await shell.gotoRoute('print-batches');
  await expect(batchesPage.rowById(printBatchId)).toContainText('Chưa nhập kho');

  await shell.navigateViaSidebar('receipts');
  await receiptsPage.openCreate();
  await receiptsPage.fillReceiptForm({
    receivingCustodianLabel: HEADQUARTERS.shortLabel,
    lines: [{ printBatchId }],
  });
  await expect(receiptsPage.serialFromInput).toHaveValue('250000001');
  await expect(receiptsPage.serialToInput).toHaveValue('250000100');
  await receiptsPage.quantityInput.fill('40');
  await expect(receiptsPage.serialToInput).toHaveValue('250000040');
  await receiptsPage.serialToInput.fill('250000030');
  await receiptsPage.quantityInput.fill('30');
  await expect(receiptsPage.serialToInput).toHaveValue('250000030');
  expect((await receiptsPage.submit()).status()).toBe(201);
  await expect(receiptsPage.savedToast).toHaveText(/PN\d{6}/);

  await shell.navigateViaSidebar('print-batches');
  await expect(batchesPage.rowById(printBatchId)).toContainText('Nhập một phần');
  await expect(batchesPage.rowById(printBatchId)).toContainText('30/100');

  await shell.navigateViaSidebar('receipts');
  await receiptsPage.openCreate();
  await receiptsPage.fillReceiptForm({
    receivingCustodianLabel: HEADQUARTERS.shortLabel,
    lines: [{ printBatchId }],
  });
  await expect(receiptsPage.serialFromInput).toHaveValue('250000031');
  await expect(receiptsPage.serialToInput).toHaveValue('250000100');
  expect((await receiptsPage.submit()).status()).toBe(201);

  await shell.navigateViaSidebar('print-batches');
  await expect(batchesPage.rowById(printBatchId)).toContainText('Đã nhập đủ');
});

test('lists only the print batches of the template chosen on the receipt line', async ({
  api,
  shell,
  receiptsPage,
  runTag,
  trackTemplate,
}) => {
  const createPrintedTemplate = async (code: string) => {
    const templateId = await api.createTemplate({
      code,
      version: 1,
      name: `Mẫu ${code}`,
      promulgationDecision: 'QĐ-LI-02',
      approvedAt: '2026-01-10',
      ownershipScope: 'HQ_SHARED',
      distributionUnitId: BOOK.id,
      managementUnitId: SHEET.id,
      trackingMode: 'QUANTITY',
      plyCount: 1,
      contentMode: 'WITH_CONTENT',
    });
    trackTemplate(templateId);
    const batchId = await api.recordPrintBatch({
      templateId,
      printerId: await api.firstActivePrinterId(),
      printedOn: '2026-01-15',
      quantity: 100,
      quantityUnitId: SHEET.id,
      unitCost: 500,
      currency: 'VND',
    });
    return { code, batchOption: new RegExp(`Lô #${batchId}\\b`) };
  };
  const first = await createPrintedTemplate(`LM-A-${runTag}`);
  const second = await createPrintedTemplate(`LM-B-${runTag}`);

  await shell.gotoRoute('receipts');
  await receiptsPage.openCreate();
  await receiptsPage.batchSelect.click();
  await expect(receiptsPage.option(first.batchOption)).toBeVisible();
  await expect(receiptsPage.option(second.batchOption)).toBeVisible();
  await receiptsPage.batchSelect.press('Escape');
  await expect(receiptsPage.options).toHaveCount(0);

  await receiptsPage.fillReceiptForm({ lines: [{ templateCode: first.code }] });
  await receiptsPage.batchSelect.click();
  await expect(receiptsPage.options).toHaveText(['Chọn lô in', first.batchOption]);
  await receiptsPage.option(first.batchOption).click();
  await expect(receiptsPage.batchSelect).toContainText(first.code);
  await expect(receiptsPage.quantityInput).toHaveValue('100');

  await receiptsPage.fillReceiptForm({ lines: [{ templateCode: second.code }] });
  await expect(receiptsPage.batchSelect).toContainText('Chọn lô in');
  await receiptsPage.batchSelect.click();
  await expect(receiptsPage.options).toHaveText(['Chọn lô in', second.batchOption]);
  await receiptsPage.batchSelect.press('Escape');
  await receiptsPage.cancel();
});
