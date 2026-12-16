import type { Locator } from '@playwright/test';
import { BasePage, type CsvDownloadResult } from './base.page';

export class CustodianStockPage extends BasePage {
  // --- Locators ---
  readonly serialTab = this.page.getByRole('tab', { name: /Ấn chỉ quản lý theo Seri/ });
  readonly quantityTab = this.page.getByRole('tab', { name: /Ấn chỉ quản lý theo Số lượng/ });
  readonly serialSearchInput = this.page.getByLabel('Tìm theo số seri');
  readonly templateFilter = this.page.getByLabel('Lọc mẫu ấn chỉ tồn kho');
  readonly holdingRows = this.page.getByTestId('serial-holding-row');
  readonly quantityRows = this.page.getByTestId('quantity-balance-row');
  readonly exportCsvButton = this.page.getByRole('button', { name: 'Xuất CSV' });

  // --- Parameterized locators ---
  kpi(
    name: 'available-serials' | 'intransit-serials' | 'available-quantity' | 'held-templates',
  ): Locator {
    return this.page.getByTestId(`kpi-${name}`);
  }

  /** `templateCode` disambiguates ranges that other runs on a shared DB may hold identically. */
  holdingRow(serialFrom: string, serialTo: string, templateCode?: string): Locator {
    let rows = this.holdingRows.filter({ hasText: serialFrom }).filter({ hasText: serialTo });
    if (templateCode) rows = rows.filter({ hasText: templateCode });
    return rows.first();
  }

  quantityRow(templateCode: string): Locator {
    return this.quantityRows.filter({ hasText: templateCode }).first();
  }

  /** The Khả dụng, Đang giao nhận and Tổng cộng cells of a QUANTITY balance row. */
  quantityCells(templateCode: string): Locator[] {
    const cells = this.quantityRow(templateCode).getByRole('cell');
    return [cells.nth(2), cells.nth(3), cells.nth(4)];
  }

  // --- Actions ---
  async selectTab(tab: 'serial' | 'quantity'): Promise<void> {
    await (tab === 'serial' ? this.serialTab : this.quantityTab).click();
  }

  async searchSerial(serial: string): Promise<void> {
    await this.serialSearchInput.fill(serial);
  }

  async filterByTemplate(templateCode: string): Promise<void> {
    await this.selectOption(this.templateFilter, new RegExp(templateCode));
  }

  async clickAllocateRange(serialFrom: string, serialTo: string): Promise<void> {
    await this.holdingRow(serialFrom, serialTo)
      .getByRole('button', { name: 'Cấp phát dải này' })
      .click();
  }

  async exportCsv(): Promise<CsvDownloadResult> {
    return this.triggerCsvDownload(this.exportCsvButton);
  }
}