import { expect, test } from '../fixtures';
import { BOOK, SHEET, serialSchema } from '../support/reference';

test('suggests unused serials for a new print batch and moves the last one with the quantity', async ({
  api,
  shell,
  batchesPage,
  runTag,
  trackTemplate,
}) => {
  const templateCode = `LI-SERI-${runTag}`;
  const templateId = await api.createTemplate({
    code: templateCode,
    version: 1,
    name: `Mẫu gợi ý seri ${runTag}`,
    promulgationDecision: 'QĐ-LI-02',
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

  await shell.gotoRoute('print-batches');
  await batchesPage.openCreate();
  await batchesPage.selectTemplate(templateCode);
  await batchesPage.quantityInput.fill('60');
  await expect(batchesPage.serialFromInput).toHaveValue('250000001');
  await expect(batchesPage.serialToInput).toHaveValue('250000060');
  await batchesPage.quantityInput.fill('40');
  await expect(batchesPage.serialToInput).toHaveValue('250000040');
  expect((await batchesPage.create()).status()).toBe(201);
  await expect(batchesPage.sheetHeading).toBeHidden();

  await batchesPage.openCreate();
  await batchesPage.selectTemplate(templateCode);
  await batchesPage.quantityInput.fill('10');
  await expect(batchesPage.serialFromInput).toHaveValue('250000041');
  await expect(batchesPage.serialToInput).toHaveValue('250000050');
  await batchesPage.serialFromInput.fill('250000101');
  await expect(batchesPage.serialToInput).toHaveValue('250000110');
  await batchesPage.serialToInput.fill('250000300');
  await batchesPage.quantityInput.fill('20');
  await expect(batchesPage.serialToInput).toHaveValue('250000300');
  await expect(batchesPage.serialFromInput).toHaveValue('250000101');
  expect((await batchesPage.create()).status()).toBe(201);
  await expect(batchesPage.sheetHeading).toBeHidden();
});
