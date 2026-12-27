import { expect, test } from '../fixtures';
import { API_BASE } from '../pages/base.page';
import { BOOK, SHEET } from '../support/reference';

test.describe('Template list pagination', () => {
  test('the server pages, filters and sorts the template list', async ({
    page,
    shell,
    templatesPage,
    api,
    runTag,
    trackTemplate,
  }) => {
    const codes = ['A', 'B', 'C'].map((letter) => `PG${letter}-${runTag}`);
    for (const code of codes) {
      trackTemplate(
        await api.createTemplate({
          code,
          version: 1,
          name: `Phân trang ${runTag}`,
          promulgationDecision: 'QĐ-PG-01',
          approvedAt: '2026-12-15',
          ownershipScope: 'HQ_SHARED',
          distributionUnitId: BOOK.id,
          managementUnitId: SHEET.id,
          trackingMode: 'QUANTITY',
          plyCount: 1,
          contentMode: 'BLANK',
          serialSchemaId: null,
        }),
      );
    }

    await shell.gotoRoute('templates');
    await templatesPage.setPageSize(10);
    const { total } = await templatesPage.currentRange();
    expect(total).toBeGreaterThanOrEqual(11);
    const secondPageEnd = Math.min(20, total);
    await templatesPage.expectRows(1, 10, total);
    const firstPageIds = await templatesPage.rowIds();
    expect(firstPageIds).toHaveLength(10);

    await templatesPage.nextPageButton.click();
    await templatesPage.expectRows(11, secondPageEnd, total);
    const secondPageIds = await templatesPage.rowIds();
    expect(secondPageIds).toHaveLength(secondPageEnd - 10);
    expect(secondPageIds.some((id) => firstPageIds.includes(id))).toBe(false);

    await templatesPage.previousPageButton.click();
    await templatesPage.expectRows(1, 10, total);

    await templatesPage.pageButton(2).click();
    await templatesPage.expectRows(11, secondPageEnd, total);

    await templatesPage.previousPageButton.focus();
    await page.keyboard.press('Enter');
    await templatesPage.expectRows(1, 10, total);

    await templatesPage.pageButton(2).click();
    await templatesPage.expectRows(11, secondPageEnd, total);
    await templatesPage.searchInput.fill(`-${runTag}`);
    await templatesPage.expectRows(1, 3, 3);
    await expect(templatesPage.rows).toHaveCount(3);
    for (const code of codes) {
      await expect(templatesPage.rowByCode(code)).toBeVisible();
    }

    await templatesPage.resetSearchButton.click();
    await templatesPage.expectRows(1, 10, total);

    await templatesPage.sortByIdButton.click();
    await templatesPage.expectRows(1, 10, total);
    const ascendingFirstPage = await templatesPage.rowIds();
    const lowest = (await (
      await page.request.get(`${API_BASE}/catalog/certificate-templates?sort=id&pageSize=1`)
    ).json()) as { data: { items: { id: number }[] } };
    expect(ascendingFirstPage[0]).toBe(lowest.data.items[0].id);

    await templatesPage.pageButton(2).click();
    await templatesPage.expectRows(11, secondPageEnd, total);
    const ascendingSecondPage = await templatesPage.rowIds();
    expect(ascendingSecondPage[0]).toBeGreaterThan(ascendingFirstPage[9]);
  });
});
