import { expect, test } from '../fixtures';

// KPI totals are custodian-wide and the DB is shared across runs, so they are asserted as deltas
// against a baseline read right after the receipt.
const fmt = (n: number) => new Intl.NumberFormat('vi-VN').format(n);
const parse = (text: string) => Number(text.replaceAll('.', ''));

test.describe('Serialized certificate full lifecycle', () => {
  test('template -> print batch -> receipt auto-fill -> 3-way split allocation -> handover confirm -> adjacent merge', async ({
    shell,
    templatesPage,
    batchesPage,
    receiptsPage,
    stockPage,
    allocationsPage,
    runTag,
    trackTemplate,
    page,
  }) => {
    test.setTimeout(120_000); // several Keycloak sign-ins
    const tplCode = `67M-${runTag}`;
    const receiptCode = `PN-${runTag}`;
    const alloc1Code = `CP1-${runTag}`;
    const alloc2Code = `CP2-${runTag}`;

    // 1. Create SERIALIZED template using schema #1 (250000001)
    await shell.gotoRoute('templates');
    const templateId = await templatesPage.createTemplate({
      code: tplCode,
      version: 1,
      name: `GCN Xe mô tô ${runTag}`,
      promulgationDecision: 'QĐ 67/2023',
      lineOfBusiness: 'BH XeCG',
      insuredObject: 'Xe gắn máy',
      distributionUnitLabel: 'Quyển',
      managementUnitLabel: 'Tờ',
      ownershipScope: 'HQ_SHARED',
      trackingMode: 'SERIALIZED',
      serialSchemaLabel: /#1 PLAIN \(250000001\)/,
      plyCount: 2,
      contentMode: 'WITH_CONTENT',
    });
    trackTemplate(templateId);

    // 2. Record completed Print Batch
    await shell.navigateViaSidebar('print-batches');
    const batchId = await batchesPage.createBatch({
      templateCode: tplCode,
      printerLabel: /Công ty CP In Tài Chính/,
      quantity: 200,
      unitLabel: 'Quyển',
      unitCost: 5000,
      currency: 'VND',
      serialFrom: '250000001',
      serialTo: '250002000',
    });

    // 3. Record Stock Receipt using PrintBatch auto-fill
    await shell.navigateViaSidebar('receipts');
    await receiptsPage.openCreate();
    await receiptsPage.fillReceiptForm({
      code: receiptCode,
      attachmentRef: `BBGN-${runTag}`,
      lines: [{ printBatchId: batchId }],
    });
    // PrintBatch auto-fill populated serial bounds and quantity
    await expect(receiptsPage.input('Từ seri dòng 1')).toHaveValue('250000001');
    await expect(receiptsPage.input('Đến seri dòng 1')).toHaveValue('250002000');
    await expect(receiptsPage.input('Số lượng dòng 1')).toHaveValue('200');

    expect((await receiptsPage.submit()).status()).toBe(201);
    await expect(receiptsPage.receiptRow(receiptCode)).toBeVisible();

    // 4. Custodian 1 stock & launch "Cấp phát dải này" shortcut
    await shell.navigateViaSidebar('stock');
    await stockPage.filterByTemplate(tplCode);
    await expect(stockPage.holdingRows).toHaveCount(1);
    await expect(stockPage.holdingRow('250000001', '250002000')).toContainText('AVAILABLE');
    const baseAvailable = parse(await stockPage.kpi('available-serials').innerText());
    const baseInTransit = parse(await stockPage.kpi('intransit-serials').innerText());

    await stockPage.clickAllocateRange('250000001', '250002000');
    await expect(page).toHaveURL(/#\/allocations$/);
    // The shortcut opens the sheet with the template and the whole holding range prefilled
    await expect(allocationsPage.input('Từ seri dòng 1')).toHaveValue('250000001');
    await expect(allocationsPage.input('Đến seri dòng 1')).toHaveValue('250002000');

    // 5. Narrow to middle slice 250000101..250000300 (20 books of 10 sheets) -> Custodian 2
    await allocationsPage.fillAllocationForm({
      code: alloc1Code,
      toCustodianLabel: /BM An Giang \(#2\)/,
      lines: [
        { quantity: 20, packagingUnitLabel: 'Quyển', serialFrom: '250000101', serialTo: '250000300' },
      ],
    });
    expect((await allocationsPage.submit()).status()).toBe(201);

    // The sender sees the pending allocation but cannot confirm it; 3-level grid shows the line
    const alloc1 = allocationsPage.allocationRow(alloc1Code);
    await expect(alloc1).toContainText('PENDING_CONFIRMATION');
    await expect(alloc1.getByRole('button', { name: 'Xác nhận nhận' })).toHaveCount(0);
    await allocationsPage.expandAllocation(alloc1Code);
    const group = allocationsPage.level2Rows.filter({ hasText: tplCode }).first();
    await expect(group).toContainText('20');
    await allocationsPage.expandTemplateGroup(alloc1Code, tplCode);
    await expect(allocationsPage.level3Rows.filter({ hasText: '250000101' })).toBeVisible();

    // 6. Verify 3-way split on Custodian 1 stock
    await shell.navigateViaSidebar('stock');
    await stockPage.filterByTemplate(tplCode);
    await expect(stockPage.holdingRows).toHaveCount(3);
    await expect(stockPage.holdingRow('250000001', '250000100')).toContainText('AVAILABLE');
    await expect(stockPage.holdingRow('250000101', '250000300')).toContainText('IN_TRANSIT');
    await expect(stockPage.holdingRow('250000301', '250002000')).toContainText('AVAILABLE');
    await expect(stockPage.kpi('available-serials')).toHaveText(fmt(baseAvailable - 200));
    await expect(stockPage.kpi('intransit-serials')).toHaveText(fmt(baseInTransit + 200));

    // 7. Switch to Custodian 2 -> sidebar pending badge -> confirm handover (204)
    await shell.switchCustodian(/BM An Giang \(#2\)/);
    await shell.setActiveUser('qldl.angiang');
    await shell.navigateViaSidebar('allocations');
    await allocationsPage.selectTab('pending');
    await expect(allocationsPage.allocationRow(alloc1Code)).toBeVisible();
    await shell.expectPendingBadgeMatchesRows();
    await allocationsPage.confirmAllocation(alloc1Code);
    await expect(allocationsPage.allocationRow(alloc1Code)).toHaveCount(0);
    await shell.expectPendingBadgeMatchesRows();

    await allocationsPage.selectTab('all');
    const confirmed1 = allocationsPage.allocationRow(alloc1Code);
    await expect(confirmed1).toContainText('CONFIRMED');
    await expect(confirmed1).toContainText('Xác nhận: qldl.angiang');
    await expect(confirmed1.getByRole('button', { name: 'Xác nhận nhận' })).toHaveCount(0);

    await shell.navigateViaSidebar('stock');
    await stockPage.filterByTemplate(tplCode);
    await expect(stockPage.holdingRows).toHaveCount(1);
    await expect(stockPage.holdingRow('250000101', '250000300')).toContainText('AVAILABLE');

    // Custodian 1 released the in-transit slice: two available ranges remain
    await shell.setActiveUser('kt.tsc');
    await shell.switchCustodian(/Kho TSC \(#1\)/);
    // Signing in again reloads the page, which clears the template filter.
    await stockPage.filterByTemplate(tplCode);
    await expect(stockPage.holdingRows).toHaveCount(2);
    await expect(stockPage.holdingRows.filter({ hasText: 'IN_TRANSIT' })).toHaveCount(0);
    await expect(stockPage.kpi('available-serials')).toHaveText(fmt(baseAvailable - 200));
    await expect(stockPage.kpi('intransit-serials')).toHaveText(fmt(baseInTransit));
    await expect(stockPage.holdingRow('250000001', '250000100')).toContainText('AVAILABLE');
    await expect(stockPage.holdingRow('250000301', '250002000')).toContainText('AVAILABLE');

    // 8. Allocate adjacent slice 250000301..250000400 and confirm -> backend auto-merge renders as one range
    await shell.navigateViaSidebar('allocations');
    await allocationsPage.openCreate();
    await allocationsPage.fillAllocationForm({
      code: alloc2Code,
      lines: [
        {
          templateCode: tplCode,
          quantity: 10,
          packagingUnitLabel: 'Quyển',
          serialFrom: '250000301',
          serialTo: '250000400',
        },
      ],
    });
    expect((await allocationsPage.submit()).status()).toBe(201);

    await shell.setActiveUser('qldl.angiang');
    await shell.switchCustodian(/BM An Giang \(#2\)/);
    await allocationsPage.selectTab('pending');
    await allocationsPage.confirmAllocation(alloc2Code);
    await expect(allocationsPage.allocationRow(alloc2Code)).toHaveCount(0);
    await shell.expectPendingBadgeMatchesRows();

    await shell.navigateViaSidebar('stock');
    await stockPage.filterByTemplate(tplCode);
    await expect(stockPage.holdingRows).toHaveCount(1);
    await expect(stockPage.holdingRow('250000101', '250000400')).toContainText('AVAILABLE');
  });
});
