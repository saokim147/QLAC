import { API_BASE, idFromEnvelope } from '../pages/base.page';
import { expect, test } from '../fixtures';
import { BOOK, SHEET } from '../support/reference';

test.describe('Print batch list pagination', () => {
  test('the server pages and filters the batch list, and the URL keeps the page', async ({
    page,
    shell,
    batchesPage,
    api,
    runTag,
    trackTemplate,
  }) => {
    const code = `PB-${runTag}`;
    const templateId = await api.createTemplate({
      code,
      version: 1,
      name: `Phân trang lô in ${runTag}`,
      promulgationDecision: 'QĐ-PB-01',
      approvedAt: '2026-12-15',
      ownershipScope: 'HQ_SHARED',
      distributionUnitId: BOOK.id,
      managementUnitId: SHEET.id,
      trackingMode: 'QUANTITY',
      plyCount: 1,
      contentMode: 'BLANK',
      serialSchemaId: null,
    });
    trackTemplate(templateId);

    const printersRes = await page.request.get(`${API_BASE}/catalog/printers/all`);
    expect(printersRes.ok()).toBe(true);
    const printersEnvelope = (await printersRes.json()) as { data: Array<{ id: number; status: string }> };
    const printerId = printersEnvelope.data.find((p) => p.status === 'ACTIVE')!.id;

    const ids: number[] = [];
    for (let day = 1; day <= 11; day++) {
      const response = await api.post(
        `${API_BASE}/catalog/print-batches`,
        {
          templateId,
          printerId,
          printedOn: `2026-12-${String(day).padStart(2, '0')}`,
          quantity: 10,
          quantityUnitId: BOOK.id,
          unitCost: 5,
          currency: 'VND',
        },
        201,
      );
      ids.push(idFromEnvelope(await response.json()));
    }
    const oldestId = ids[0];
    const newestId = ids[ids.length - 1];

    await shell.gotoRoute('print-batches');
    await batchesPage.selectOption(batchesPage.templateFilter, new RegExp(code));
    await batchesPage.expectRows(1, 11, 11);

    await batchesPage.setPageSize(10);
    await batchesPage.expectRows(1, 10, 11);
    await expect(batchesPage.rows.first()).toContainText(`#${newestId}`);
    await expect(batchesPage.rowById(oldestId)).toHaveCount(0);
    await expect(batchesPage.totalCost).toHaveText('Tổng chi phí lọc: 550 VND');

    await batchesPage.pagerButton('Trang sau').click();
    await batchesPage.expectRows(11, 11, 11);
    await expect(batchesPage.rowById(oldestId)).toBeVisible();
    await expect(batchesPage.totalCost).toHaveText('Tổng chi phí lọc: 550 VND');

    await page.reload();
    await batchesPage.expectRows(11, 11, 11);
    await expect(batchesPage.rowById(oldestId)).toBeVisible();

    await page.goBack();
    await batchesPage.expectRows(1, 10, 11);
    await page.goForward();
    await batchesPage.expectRows(11, 11, 11);

    const deleted = await batchesPage.delete(oldestId);
    expect(deleted.status()).toBe(204);
    await batchesPage.expectRows(1, 10, 10);
    await expect(batchesPage.pager).toHaveCount(0);
    await expect(batchesPage.totalCost).toHaveText('Tổng chi phí lọc: 500 VND');
  });
});
