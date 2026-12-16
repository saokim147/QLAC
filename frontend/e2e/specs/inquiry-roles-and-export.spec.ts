import { expect, test } from '../fixtures';
import { API_BASE } from '../pages/base.page';

// KPI totals are custodian-wide and the DB is shared across runs, so they are asserted as deltas
// against a baseline read before this test creates anything.
const fmt = (n: number) => new Intl.NumberFormat('vi-VN').format(n);
const parse = (text: string) => Number(text.replaceAll('.', ''));
const OWNER = /BM Vũng Tàu \(#4\)/;
const RECIPIENT = /BM Bình Dương \(#3\)/;

test.describe('3-level grid rollup, serial containment, Leadership mode & UTF-8 BOM CSV export', () => {
  test('expands 3-level receipt rollups, matches serial containment, hides mutating buttons in Leadership mode, and exports BOM CSV', async ({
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

    await shell.gotoRoute('stock');
    await shell.switchCustodian(OWNER);
    const baseAvailable = parse(await stockPage.kpi('available-serials').innerText());
    const baseInTransit = parse(await stockPage.kpi('intransit-serials').innerText());

    // Fast API setup against the live backend so this spec focuses on inquiry, roles & export
    const tplId = await api.createTemplate({
      code: tplCode,
      version: 1,
      name: `Mẫu tra cứu báo cáo ${runTag}`,
      promulgationDecision: 'QĐ-INQ-01',
      approvedAt: '2026-01-10',
      ownershipScope: 'HQ_SHARED',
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
      receivingCustodianId: 4,
      receivedOn: '2026-01-15',
      recordedBy: 'qldl.vungtau',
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

    // 1. 3-level expansion & rollup arithmetic on StockReceiptsPage
    await shell.gotoRoute('receipts');
    await expect(receiptsPage.receiptRow(receiptCode)).toContainText('15.000 VND');
    await receiptsPage.expandReceipt(receiptCode);
    const level2 = receiptsPage.level2Rows().filter({ hasText: tplCode }).first();
    await expect(level2).toContainText('SL ĐV: 10');
    await expect(level2).toContainText('Số tờ: 100');
    await expect(level2).toContainText('2 dòng');
    await expect(level2).toContainText('15.000 VND');

    await receiptsPage.expandTemplateGroup(receiptCode, tplCode);
    const line1 = receiptsPage.level3Rows().filter({ hasText: 'BM-00001' });
    const line2 = receiptsPage.level3Rows().filter({ hasText: 'BM-00051' });
    await expect(line1).toContainText('5.000 VND');
    await expect(line2).toContainText('10.000 VND');
    await expect(receiptsPage.level3Rows()).toHaveCount(2);

    // 2. KPI totals and serial containment search on CustodianStockPage
    await shell.switchCustodian(OWNER);
    await shell.navigateViaSidebar('stock');
    await expect(stockPage.kpi('available-serials')).toHaveText(fmt(baseAvailable + 100));
    await expect(stockPage.kpi('intransit-serials')).toHaveText(fmt(baseInTransit));

    await stockPage.filterByTemplate(tplCode);
    await stockPage.searchSerial('BM-00025');
    await expect(stockPage.holdingRow('BM-00001', 'BM-00100', tplCode)).toBeVisible();

    await stockPage.searchSerial('BM-00999');
    await expect(stockPage.holdingRows()).toHaveCount(0);
    await stockPage.searchSerial('');

    // 3. Leadership / Read-Only mode hides the allocate shortcut; CSV export stays available
    await shell.setRoleMode('leadership');
    await expect(page.getByRole('button', { name: 'Cấp phát dải này' })).toHaveCount(0);
    const csv = await stockPage.exportCsv();
    expect(csv.filename).toMatch(/ton-kho-seri-don-vi-4\.csv$/);
    expect(csv.hasUtf8Bom).toBe(true);
    expect(csv.text).toContain('Mã mẫu');
    expect(csv.text).toContain(tplCode);
    expect(csv.text).toContain('BM-00001');
    await expect(csv.text.split('\r\n').filter((l) => l.includes(tplCode))).toHaveLength(1);
    await shell.setRoleMode('entry');

    // 4. Pending allocation: the sender cannot confirm, the recipient can
    await api.post(`${API_BASE}/custody/allocations`, {
      code: allocCode,
      fromCustodianId: 4,
      toCustodianId: 3,
      allocatedOn: '2026-01-15',
      recordedBy: 'qldl.vungtau',
      lines: [
        { templateId: tplId, quantity: 5, packagingUnitId: 1, serialFrom: 'BM-00001', serialTo: 'BM-00050' },
      ],
    }, 201);

    await shell.navigateViaSidebar('allocations');
    const confirmButton = allocationsPage.allocationRow(allocCode).getByRole('button', {
      name: 'Xác nhận nhận',
    });
    await expect(confirmButton).toHaveCount(0);

    await shell.switchCustodian(RECIPIENT);
    await allocationsPage.selectTab('pending');
    await expect(confirmButton).toHaveCount(1);
    await shell.expectPendingBadgeMatchesRows();

    // 5. Leadership / Read-Only mode hides every mutating control on all 5 screens
    await shell.setRoleMode('leadership');
    await expect(confirmButton).toHaveCount(0);
    await shell.expectPendingBadgeMatchesRows();

    await shell.navigateViaSidebar('receipts');
    await expect(page.getByRole('button', { name: 'Nhập kho mới' })).toHaveCount(0);

    await shell.navigateViaSidebar('allocations');
    await expect(page.getByRole('button', { name: 'Lập phiếu cấp phát' })).toHaveCount(0);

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

    // Hand the pending allocation over so later specs start from a clean badge
    await shell.setRoleMode('entry');
    await shell.navigateViaSidebar('allocations');
    await allocationsPage.selectTab('pending');
    await allocationsPage.confirmAllocation(allocCode);
    await expect(allocationsPage.allocationRow(allocCode)).toHaveCount(0);
    await shell.expectPendingBadgeMatchesRows();
  });
});
