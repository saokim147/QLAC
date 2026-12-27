import { expect, test } from '../fixtures';
import { getSerialSchemaLabel } from '../../src/reference-data';
import { AN_GIANG, HEADQUARTERS, serialSchema } from '../support/reference';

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
    test.setTimeout(120_000);
    const tplCode = `67M-${runTag}`;
    const receiptCode = `PN-${runTag}`;
    const alloc1Code = `CP1-${runTag}`;
    const alloc2Code = `CP2-${runTag}`;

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
      serialSchemaLabel: getSerialSchemaLabel(serialSchema('25')),
      plyCount: 2,
      contentMode: 'WITH_CONTENT',
    });
    trackTemplate(templateId);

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

    await shell.navigateViaSidebar('receipts');
    await receiptsPage.openCreate();
    await receiptsPage.fillReceiptForm({
      code: receiptCode,
      attachmentRef: `BBGN-${runTag}`,
      lines: [{ printBatchId: batchId }],
    });
    await expect(receiptsPage.serialFromInput).toHaveValue('250000001');
    await expect(receiptsPage.serialToInput).toHaveValue('250002000');
    await expect(receiptsPage.quantityInput).toHaveValue('200');

    expect((await receiptsPage.submit()).status()).toBe(201);
    await expect(receiptsPage.receiptRow(receiptCode)).toBeVisible();

    await shell.navigateViaSidebar('stock');
    await stockPage.filterByTemplate(tplCode);
    await expect(stockPage.holdingRows).toHaveCount(1);
    await expect(stockPage.holdingRow('250000001', '250002000')).toContainText('AVAILABLE');
    const baseAvailable = parse(await stockPage.availableSerials.innerText());
    const baseInTransit = parse(await stockPage.inTransitSerials.innerText());

    await stockPage.clickAllocateRange('250000001', '250002000');
    await expect(page).toHaveURL(/#\/allocations$/);
    await expect(allocationsPage.serialFromInput).toHaveValue('250000001');
    await expect(allocationsPage.serialToInput).toHaveValue('250002000');

    await allocationsPage.fillAllocationForm({
      code: alloc1Code,
      toCustodianLabel: AN_GIANG.shortLabel,
      lines: [
        { quantity: 20, packagingUnitLabel: 'Quyển', serialFrom: '250000101', serialTo: '250000300' },
      ],
    });
    expect((await allocationsPage.submit()).status()).toBe(201);

    const alloc1 = allocationsPage.allocationRow(alloc1Code);
    await expect(alloc1).toContainText('PENDING_CONFIRMATION');
    await expect(allocationsPage.confirmButton(alloc1Code)).toHaveCount(0);
    await allocationsPage.expandAllocation(alloc1Code);
    const group = allocationsPage.level2Row(tplCode);
    await expect(group).toContainText('20');
    await allocationsPage.expandTemplateGroup(alloc1Code, tplCode);
    await expect(allocationsPage.level3Row('250000101')).toBeVisible();

    await shell.navigateViaSidebar('stock');
    await stockPage.filterByTemplate(tplCode);
    await expect(stockPage.holdingRows).toHaveCount(3);
    await expect(stockPage.holdingRow('250000001', '250000100')).toContainText('AVAILABLE');
    await expect(stockPage.holdingRow('250000101', '250000300')).toContainText('IN_TRANSIT');
    await expect(stockPage.holdingRow('250000301', '250002000')).toContainText('AVAILABLE');
    await expect(stockPage.availableSerials).toHaveText(fmt(baseAvailable - 200));
    await expect(stockPage.inTransitSerials).toHaveText(fmt(baseInTransit + 200));

    await shell.switchCustodian(AN_GIANG.shortLabel);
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
    await expect(allocationsPage.confirmButton(alloc1Code)).toHaveCount(0);

    await shell.navigateViaSidebar('stock');
    await stockPage.filterByTemplate(tplCode);
    await expect(stockPage.holdingRows).toHaveCount(1);
    await expect(stockPage.holdingRow('250000101', '250000300')).toContainText('AVAILABLE');

    await shell.setActiveUser('kt.tsc');
    await shell.switchCustodian(HEADQUARTERS.shortLabel);
    await stockPage.filterByTemplate(tplCode);
    await expect(stockPage.holdingRows).toHaveCount(2);
    await expect(stockPage.holdingRows.filter({ hasText: 'IN_TRANSIT' })).toHaveCount(0);
    await expect(stockPage.availableSerials).toHaveText(fmt(baseAvailable - 200));
    await expect(stockPage.inTransitSerials).toHaveText(fmt(baseInTransit));
    await expect(stockPage.holdingRow('250000001', '250000100')).toContainText('AVAILABLE');
    await expect(stockPage.holdingRow('250000301', '250002000')).toContainText('AVAILABLE');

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
    await shell.switchCustodian(AN_GIANG.shortLabel);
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
