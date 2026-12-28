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
