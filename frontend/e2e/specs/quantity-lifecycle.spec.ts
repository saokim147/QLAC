import { format } from 'date-fns';
import { expect, test } from '../fixtures';
import type { CustodianStockPage } from '../pages/custodian-stock.page';
import { BINH_DUONG, BINH_DUONG_DEPARTMENT, SHEET } from '../support/reference';

const fmt = (n: number) => new Intl.NumberFormat('vi-VN').format(n);
const parse = (text: string) => Number(text.replaceAll('.', ''));
const SENDER = BINH_DUONG.shortLabel;
const RECIPIENT = BINH_DUONG_DEPARTMENT.shortLabel;

async function expectBalance(
  stockPage: CustodianStockPage,
  tplCode: string,
  [available, inTransit, total]: [string, string, string],
): Promise<void> {
  const cells = stockPage.quantityCells(tplCode);
  await expect(cells[0]).toHaveText(available);
  await expect(cells[1]).toHaveText(inTransit);
  await expect(cells[2]).toHaveText(total);
}

test.describe('Unserialized (QUANTITY) lifecycle and unit lock', () => {
  test('hides serial fields, locks packaging unit to managementUnitId, sends null serials, and updates QuantityBalances', async ({
    api,
    shell,
    templatesPage,
    receiptsPage,
    allocationsPage,
    stockPage,
    runTag,
    trackTemplate,
  }) => {
    test.setTimeout(120_000);
    const tplCode = `BHTN-${runTag}`;

    await shell.gotoRoute('stock');
    await shell.switchCustodian(SENDER);
    await stockPage.selectTab('quantity');
    const baseAvailable = parse(await stockPage.availableQuantity.innerText());

    await shell.navigateViaSidebar('templates');
    const templateId = await templatesPage.createTemplate({
      code: tplCode,
      version: 1,
      name: `BH Tai nạn 24/7 ${runTag}`,
      promulgationDecision: 'QĐ 247/2025',
      lineOfBusiness: 'BHCN',
      distributionUnitLabel: 'Tờ',
      managementUnitLabel: 'Tờ',
      ownershipScope: 'HQ_SHARED',
      trackingMode: 'QUANTITY',
      plyCount: 1,
      contentMode: 'WITH_CONTENT',
    });
    trackTemplate(templateId);
    const printBatchId = await api.recordPrintBatch({
      templateId,
      printerId: await api.firstActivePrinterId(),
      printedOn: format(new Date(), 'yyyy-MM-dd'),
      quantity: 500,
      quantityUnitId: SHEET.id,
      unitCost: 1500,
      currency: 'VND',
    });
    await shell.setActiveUser('qldl.binhduong');

    await shell.navigateViaSidebar('receipts');
    await receiptsPage.openCreate();
    await receiptsPage.fillReceiptForm({
      receivingCustodianLabel: SENDER,
      lines: [{ printBatchId }],
    });
    await expect(receiptsPage.quantityInput).toHaveValue('500');
    await expect(receiptsPage.serialFromInput).toHaveCount(0);
    await expect(receiptsPage.lineUnit(0)).toBeDisabled();

    const receiptRes = await receiptsPage.submit();
    expect(receiptRes.status()).toBe(201);
    expect(receiptRes.request().postDataJSON()).toMatchObject({
      lines: [{ serialFrom: null, serialTo: null }],
    });

    await shell.navigateViaSidebar('stock');
    await stockPage.selectTab('quantity');
    await stockPage.filterByTemplate(tplCode);
    await expectBalance(stockPage, tplCode, ['500', '0', '500']);
    await expect(stockPage.availableQuantity).toHaveText(fmt(baseAvailable + 500));

    await shell.navigateViaSidebar('allocations');
    await allocationsPage.openCreate();
    await allocationsPage.fillAllocationForm({
      toCustodianLabel: RECIPIENT,
      lines: [{ templateCode: tplCode, quantity: 150 }],
    });
    await expect(allocationsPage.serialFromInput).toHaveCount(0);
    await expect(allocationsPage.lineUnit(0)).toBeDisabled();

    const { code: allocCode } = await api.savedVoucher(await allocationsPage.submit());

    await shell.navigateViaSidebar('stock');
    await stockPage.selectTab('quantity');
    await stockPage.filterByTemplate(tplCode);
    await expectBalance(stockPage, tplCode, ['350', '150', '500']);
    await expect(stockPage.availableQuantity).toHaveText(fmt(baseAvailable + 350));

    const csv = await stockPage.exportCsv();
    expect(csv.filename).toMatch(new RegExp(`ton-kho-so-luong-don-vi-${BINH_DUONG.id}\\.csv$`));
    expect(csv.hasUtf8Bom).toBe(true);
    expect(csv.text).toContain('Đang giao nhận');
    expect(csv.text).toContain(tplCode);

    await shell.setActiveUser('pkt02.binhduong');
    await shell.switchCustodian(RECIPIENT);
    const recipientBase = parse(await stockPage.availableQuantity.innerText());
    await expect(stockPage.quantityRow(tplCode)).toHaveCount(0);

    await shell.navigateViaSidebar('allocations');
    await allocationsPage.selectTab('pending');
    await expect(allocationsPage.allocationRow(allocCode)).toBeVisible();
    await shell.expectPendingBadgeMatchesRows();
    await allocationsPage.confirmAllocation(allocCode);
    await expect(allocationsPage.allocationRow(allocCode)).toHaveCount(0);
    await shell.expectPendingBadgeMatchesRows();

    await shell.navigateViaSidebar('stock');
    await stockPage.selectTab('quantity');
    await stockPage.filterByTemplate(tplCode);
    await expectBalance(stockPage, tplCode, ['150', '0', '150']);
    await expect(stockPage.availableQuantity).toHaveText(fmt(recipientBase + 150));

    await shell.setActiveUser('qldl.binhduong');
    await shell.switchCustodian(SENDER);
    await stockPage.selectTab('quantity');
    await expectBalance(stockPage, tplCode, ['350', '0', '350']);
  });
});
