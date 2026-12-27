import { expect, type Locator, type Response } from '@playwright/test';
import { API_BASE, BasePage, idFromEnvelope } from './base.page';

export interface CreatePrintBatchInput {
  templateCode: string;
  printerLabel?: string | RegExp;
  quantity: number;
  unitLabel?: string;
  unitCost: number;
  currency?: string;
  serialFrom?: string;
  serialTo?: string;
}

export class PrintBatchesPage extends BasePage {
  readonly heading = this.page.getByRole('heading', { name: 'Danh mục Lô in ấn chỉ' });
  readonly editButton = this.page.getByRole('button', { name: 'Sửa' });
  readonly deleteButtons = this.page.getByRole('button', { name: 'Xóa' });
  readonly serialFromInput = this.input('Từ seri *');
  readonly currencyInput = this.input('Tiền tệ (3 ký tự) *');
  readonly currencyField = this.fieldByLabel('Tiền tệ (3 ký tự) *');
  readonly currencyError = this.fieldError('Tiền tệ (3 ký tự) *');
  readonly saveButton = this.dialog.getByRole('button', { name: 'Lưu lô in' });
  readonly createButton = this.page.getByRole('button', { name: 'Thêm lô in' });
  readonly sheetHeading = this.page.getByRole('heading', { name: 'Thêm lô in ấn chỉ' });
  readonly deleteButton = this.page.getByRole('button', { name: 'Xóa', exact: true });
  readonly deleteConfirmButton = this.page.getByRole('button', { name: 'Xác nhận xóa' });
  readonly rows = this.page.locator('tbody tr');
  readonly footer = this.page.getByText(/^Hiển thị /);
  readonly totalCost = this.page.getByText(/^Tổng chi phí lọc: /);
  readonly pageSizeSelect = this.page.getByLabel('Số dòng mỗi trang');
  readonly templateFilter = this.page.getByLabel('Lọc theo mẫu ấn chỉ');
  readonly pager = this.page.getByRole('navigation', { name: 'Chọn trang' });

  deleteConfirmHeading(id: number): Locator {
    return this.page.getByRole('heading', { name: `Xóa lô in #${id}?` });
  }

  rowById(id: number): Locator {
    return this.page
      .getByRole('row')
      .filter({ has: this.page.getByRole('cell', { name: `#${id}`, exact: true }) })
      .first();
  }

  get nextPageButton(): Locator {
    return this.pager.getByRole('button', { name: 'Trang sau' });
  }

  async filterByTemplate(templateCode: string): Promise<void> {
    await this.selectOption(this.templateFilter, new RegExp(templateCode));
  }

  async openCreate(): Promise<void> {
    await this.createButton.click();
    await expect(this.sheetHeading).toBeVisible();
  }

  async createBatch(input: CreatePrintBatchInput): Promise<number> {
    await this.openCreate();
    await this.fillForm(input);
    const response = await this.create();
    expect(response.status()).toBe(201);
    const batchId = idFromEnvelope(await response.json());
    await expect(this.sheetHeading).toBeHidden();
    await expect(this.rowById(batchId)).toBeVisible();
    return batchId;
  }

  async fillForm(input: CreatePrintBatchInput): Promise<void> {
    await this.selectOption(this.input('Mẫu ấn chỉ'), new RegExp(input.templateCode));
    if (input.printerLabel) {
      await this.selectOption(this.input('Nhà in'), input.printerLabel);
    }
    await this.input('Số lượng *').fill(String(input.quantity));
    if (input.unitLabel) {
      await this.selectOption(this.input('Đơn vị tính'), input.unitLabel);
    }
    await this.input('Đơn giá in *').fill(String(input.unitCost));
    if (input.currency !== undefined) {
      await this.input('Tiền tệ (3 ký tự) *').fill(input.currency);
    }
    if (input.serialFrom !== undefined) {
      await this.input('Từ seri *').fill(input.serialFrom);
    }
    if (input.serialTo !== undefined) {
      await this.input('Đến seri *').fill(input.serialTo);
    }
  }

  create(): Promise<Response> {
    return this.clickForResponse('Ghi nhận lô in', 'POST', `${API_BASE}/catalog/print-batches`);
  }

  async changeUnitCost(id: number, unitCost: number): Promise<Response> {
    await this.rowById(id).dblclick();
    await this.input('Đơn giá in *').fill(String(unitCost));
    return this.clickForResponse('Lưu lô in', 'PUT', `${API_BASE}/catalog/print-batches/`);
  }

  async delete(id: number): Promise<Response> {
    await this.rowById(id).click();
    await this.deleteButton.click();
    await expect(this.deleteConfirmHeading(id)).toBeVisible();
    return this.waitForApi('DELETE', `${API_BASE}/catalog/print-batches/${id}`, () =>
      this.deleteConfirmButton.click(),
    );
  }

  async expectRows(from: number, to: number, total: number): Promise<void> {
    await expect(this.footer).toHaveText(`Hiển thị ${from}–${to} / ${total} lô in`);
    await expect(this.rows).toHaveCount(to - from + 1);
  }

  async setPageSize(size: number): Promise<void> {
    await this.selectOption(this.pageSizeSelect, `${size} dòng / trang`);
  }
}
