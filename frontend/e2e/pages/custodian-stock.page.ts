import type { Locator } from '@playwright/test';
import { BasePage, type CsvDownloadResult } from './base.page';

export class CustodianStockPage extends BasePage {
  async selectTab(tab: 'serial' | 'quantity'): Promise<void> {
    const label =
      tab === 'serial' ? /Ấn chỉ quản lý theo Seri/ : /Ấn chỉ quản lý theo Số lượng/;
    await this.page.getByRole('tab', { name: label }).click();
  }

  async searchSerial(serial: string): Promise<void> {
    await this.page.getByLabel('Tìm theo số seri').fill(serial);
  }

  async filterByTemplate(templateCode: string): Promise<void> {
    await this.selectOption(
      this.page.getByLabel('Lọc mẫu ấn chỉ tồn kho'),
      new RegExp(templateCode),
    );
  }

  kpi(
    name: 'available-serials' | 'intransit-serials' | 'available-quantity' | 'held-templates',
  ): Locator {
    return this.page.getByTestId(`kpi-${name}`);
  }

  holdingRows(): Locator {
    return this.page.getByTestId('serial-holding-row');
  }

  /** `templateCode` disambiguates ranges that other runs on a shared DB may hold identically. */
  holdingRow(serialFrom: string, serialTo: string, templateCode?: string): Locator {
    let rows = this.holdingRows().filter({ hasText: serialFrom }).filter({ hasText: serialTo });
    if (templateCode) rows = rows.filter({ hasText: templateCode });
    return rows.first();
  }

  quantityRows(): Locator {
    return this.page.getByTestId('quantity-balance-row');
  }

  quantityRow(templateCode: string): Locator {
    return this.quantityRows().filter({ hasText: templateCode }).first();
  }

  /** The Khả dụng, Đang giao nhận and Tổng cộng cells of a QUANTITY balance row. */
  quantityCells(templateCode: string): Locator[] {
    const cells = this.quantityRow(templateCode).getByRole('cell');
    return [cells.nth(2), cells.nth(3), cells.nth(4)];
  }


  async clickAllocateRange(serialFrom: string, serialTo: string): Promise<void> {
    await this.holdingRow(serialFrom, serialTo)
      .getByRole('button', { name: 'Cấp phát dải này' })
      .click();
  }

  async exportCsv(): Promise<CsvDownloadResult> {
    return this.triggerCsvDownload(this.page.getByRole('button', { name: 'Xuất CSV' }));
  }
}
