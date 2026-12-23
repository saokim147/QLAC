import { expect, test } from '../fixtures';
import { API_BASE } from '../pages/base.page';

const fmt = (n: number) => new Intl.NumberFormat('vi-VN').format(n);
const parse = (text: string) => Number(text.replaceAll('.', ''));

test.describe('3-level grid rollup, serial containment, capability gating & UTF-8 BOM CSV export', () => {
  test('expands 3-level receipt rollups, matches serial containment, enforces capability gating, and exports BOM CSV', async ({
    shell,
    receiptsPage,
    allocationsPage,
    templatesPage,
    stockPage,
    runTag,
    trackTemplate,
    api,
    page,
  }) => {
    const tplCode = `INQ-${runTag}`;
    const receiptCode = `PNI-${runTag}`;
    const allocCode = `CP-${runTag}`;

    // 1. Login as BM Bình Dương (#3, catalog_editor + custody_operator)
    await shell.loginWithKeycloak('qldl.binhduong');
    const baseAvailable = parse(await stockPage.kpi('available-serials').innerText());
    const baseInTransit = parse(await stockPage.kpi('intransit-serials').innerText());

    const tplId = await api.createTemplate({
      code: tplCode,
      version: 1,
      name: `Mẫu tra cứu báo cáo ${runTag}`,
      promulgationDecision: 'QĐ-INQ-01',
      approvedAt: '2026-01-10',
      ownershipScope: 'BRANCH_LOCKED',
      ownerUnitId: 3,
      distributionUnitId: 1,
      managementUnitId: 3,
      trackingMode: 'SERIALIZED',
      serialSchemaId: 7, // BM-00001
      plyCount: 2,
      contentMode: 'WITH_CONTENT',
      lineOfBusiness: 'BH XeCG',
    });
    trackTemplate(tplId);

    await api.post(`${API_BASE}/custody/stock-receipts`, {
      code: receiptCode,
      receivingCustodianId: 3,
      receivedOn: '2026-01-15',
      lines: [
        {
          templateId: tplId,
          quantity: 5,
          packagingUnitId: 1,
          unitPrice: 1000,
          serialFrom: 'BM-00001',
          serialTo: 'BM-00050',
        },
        {
          templateId: tplId,
          quantity: 5,
          packagingUnitId: 1,
          unitPrice: 2000,
          serialFrom: 'BM-00051',
          serialTo: 'BM-00100',
        },
      ],
    }, 201);

    // 2. 3-level expansion & rollup arithmetic on StockReceiptsPage
    await shell.gotoRoute('receipts');
    await expect(receiptsPage.receiptRow(receiptCode)).toContainText('15.000 VND');
    await receiptsPage.expandReceipt(receiptCode);
    const level2 = receiptsPage.level2Rows.filter({ hasText: tplCode }).first();
    await expect(level2).toContainText('SL ĐV: 10');
    await expect(level2).toContainText('Số tờ: 100');
    await expect(level2).toContainText('2 dòng');
    await expect(level2).toContainText('15.000 VND');

    await receiptsPage.expandTemplateGroup(receiptCode, tplCode);
    const line1 = receiptsPage.level3Rows.filter({ hasText: 'BM-00001' });
    const line2 = receiptsPage.level3Rows.filter({ hasText: 'BM-00051' });
    await expect(line1).toContainText('5.000 VND');
    await expect(line2).toContainText('10.000 VND');
    await expect(receiptsPage.level3Rows).toHaveCount(2);

    // 3. KPI totals, serial containment search, and UTF-8 BOM CSV export
    await shell.navigateViaSidebar('stock');
    await expect(stockPage.kpi('available-serials')).toHaveText(fmt(baseAvailable + 100));
    await expect(stockPage.kpi('intransit-serials')).toHaveText(fmt(baseInTransit));

    await stockPage.filterByTemplate(tplCode);
    await stockPage.searchSerial('BM-00025');
    await expect(stockPage.holdingRow('BM-00001', 'BM-00100', tplCode)).toBeVisible();

    await stockPage.searchSerial('BM-00999');
    await expect(stockPage.holdingRows).toHaveCount(0);
    await stockPage.searchSerial('');

    const csv = await stockPage.exportCsv();
    expect(csv.filename).toMatch(/ton-kho-seri-don-vi-3\.csv$/);
    expect(csv.hasUtf8Bom).toBe(true);
    expect(csv.text).toContain('Mã mẫu');
    expect(csv.text).toContain(tplCode);
    expect(csv.text).toContain('BM-00001');

    // 4. Pending allocation: sender (#3) cannot confirm; recipient (#102) logs in and confirms
    await api.post(`${API_BASE}/custody/allocations`, {
      code: allocCode,
      fromCustodianId: 3,
      toCustodianId: 102,
      allocatedOn: '2026-01-15',
      lines: [
        { templateId: tplId, quantity: 5, packagingUnitId: 1, serialFrom: 'BM-00001', serialTo: 'BM-00050' },
      ],
    }, 201);

    await shell.navigateViaSidebar('allocations');
    const confirmButton = allocationsPage.allocationRow(allocCode).getByRole('button', {
      name: 'Xác nhận nhận',
    });
    await expect(confirmButton).toHaveCount(0);

    // Retire template as #3 before switching users
    await shell.logout();

    // 5. Subordinate custody-only operator (pkt01.angiang, #101) sees Catalog in read-only mode
    await shell.loginWithKeycloak('pkt01.angiang');
    await shell.navigateViaSidebar('templates');
    await expect(page.getByRole('button', { name: 'Thêm mới' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Sửa' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Ngưng sử dụng' })).toHaveCount(0);
    await templatesPage.doubleClickRow(tplCode);
    await expect(page.getByRole('button', { name: 'Lưu thay đổi' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Đóng' }).click();

    await shell.navigateViaSidebar('print-batches');
    await expect(page.getByRole('button', { name: 'Thêm lô in' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Sửa' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Xóa' })).toHaveCount(0);
    await shell.logout();

    // 6. Recipient (#102) logs in and confirms the allocation
    await shell.loginWithKeycloak('pkt02.binhduong');
    await shell.navigateViaSidebar('allocations');
    await allocationsPage.selectTab('pending');
    await expect(confirmButton).toHaveCount(1);
    await shell.expectPendingBadgeMatchesRows();
    await allocationsPage.confirmAllocation(allocCode);
    await expect(allocationsPage.allocationRow(allocCode)).toHaveCount(0);
    await shell.expectPendingBadgeMatchesRows();
  });
});
