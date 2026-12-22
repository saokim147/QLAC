import { expect, test } from '../fixtures';

test.describe('Template list pagination', () => {
  test('the server pages, filters and sorts the template list', async ({
    page,
    shell,
    templatesPage,
    api,
    runTag,
    trackTemplate,
  }) => {
    // Three extra templates on top of the seeded ones make the list longer than one page of ten.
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
          distributionUnitId: 1,
          managementUnitId: 3,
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
    // Retired templates from earlier runs stay listed, so there may be more than two pages.
    const secondPageEnd = Math.min(20, total);
    await templatesPage.expectRows(1, 10, total);
    const firstPageIds = await templatesPage.rowIds();
    expect(firstPageIds).toHaveLength(10);

    // 1. Next, Previous and a page number each load their own rows
    await templatesPage.pagerButton('Trang sau').click();
    await templatesPage.expectRows(11, secondPageEnd, total);
    const secondPageIds = await templatesPage.rowIds();
    expect(secondPageIds).toHaveLength(secondPageEnd - 10);
    expect(secondPageIds.some((id) => firstPageIds.includes(id))).toBe(false);

    await templatesPage.pagerButton('Trang trước').click();
    await templatesPage.expectRows(1, 10, total);

    await templatesPage.pagerButton(/^2$/).click();
    await templatesPage.expectRows(11, secondPageEnd, total);

    // 2. The pager works from the keyboard
    await templatesPage.pagerButton('Trang trước').focus();
    await page.keyboard.press('Enter');
    await templatesPage.expectRows(1, 10, total);

    // 3. Searching filters on the server and returns to the first page; "Tìm mới" clears it
    await templatesPage.pagerButton(/^2$/).click();
    await templatesPage.expectRows(11, secondPageEnd, total);
    await page.getByLabel('Tìm theo mã hoặc tên mẫu').fill(`-${runTag}`);
    await templatesPage.expectRows(1, 3, 3);
    await expect(templatesPage.rows).toHaveCount(3);
    for (const code of codes) {
      await expect(templatesPage.rowByCode(code)).toBeVisible();
    }

    await page.getByRole('button', { name: 'Tìm mới' }).click();
    await templatesPage.expectRows(1, 10, total);

    // 4. Sorting is applied before paging
    await page.getByRole('button', { name: 'ID', exact: true }).click();
    await templatesPage.expectRows(1, 10, total);
    const ascendingFirstPage = await templatesPage.rowIds();
    expect(ascendingFirstPage[0]).toBe(1);

    await templatesPage.pagerButton(/^2$/).click();
    await templatesPage.expectRows(11, secondPageEnd, total);
    const ascendingSecondPage = await templatesPage.rowIds();
    expect(ascendingSecondPage[0]).toBeGreaterThan(ascendingFirstPage[9]);
  });
});
