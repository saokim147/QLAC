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
  async openCreate(): Promise<void> {
    await this.page.getByRole('button', { name: 'Thêm lô in' }).click();
    await expect(this.page.getByRole('heading', { name: 'Thêm lô in ấn chỉ' })).toBeVisible();
  }

  async createBatch(input: CreatePrintBatchInput): Promise<number> {
    await this.openCreate();
    await this.fillForm(input);
    const response = await this.create();
    expect(response.status()).toBe(201);
    const batchId = idFromEnvelope(await response.json());
    await expect(this.page.getByRole('heading', { name: 'Thêm lô in ấn chỉ' })).toBeHidden();
    await expect(this.rowById(batchId)).toBeVisible();
    return batchId;
  }

  /** Fills the open sheet from `input` (everything except the template select is optional). */
  async fillForm(input: CreatePrintBatchInput): Promise<void> {
    const dlg = this.dialog();
    await this.selectOption(
      dlg.getByLabel('Mẫu ấn chỉ', { exact: true }),
      new RegExp(input.templateCode),
    );
    if (input.printerLabel) {
      await this.selectOption(dlg.getByLabel('Nhà in', { exact: true }), input.printerLabel);
    }
    await dlg.getByLabel('Số lượng *', { exact: true }).fill(String(input.quantity));
    if (input.unitLabel) {
      await this.selectOption(dlg.getByLabel('Đơn vị tính', { exact: true }), input.unitLabel);
    }
    await dlg.getByLabel('Đơn giá in *', { exact: true }).fill(String(input.unitCost));
    if (input.currency !== undefined) {
      await dlg.getByLabel('Tiền tệ (3 ký tự) *', { exact: true }).fill(input.currency);
    }
    if (input.serialFrom !== undefined) {
      await dlg.getByLabel('Từ seri *', { exact: true }).fill(input.serialFrom);
    }
    if (input.serialTo !== undefined) {
      await dlg.getByLabel('Đến seri *', { exact: true }).fill(input.serialTo);
    }
  }

  /** Submits the open sheet and returns the POST response. */
  create(): Promise<Response> {
    return this.clickForResponse('Ghi nhận lô in', 'POST', `${API_BASE}/catalog/print-batches`);
  }

  /** Opens the Edit sheet on `id` (double-click) and returns the PUT response of saving it. */
  async edit(id: number, patch: Record<string, string>): Promise<Response> {
    await this.rowById(id).dblclick();
    const dlg = this.dialog();
    for (const [label, value] of Object.entries(patch)) {
      await dlg.getByLabel(label, { exact: true }).fill(value);
    }
    return this.clickForResponse('Lưu lô in', 'PUT', `${API_BASE}/catalog/print-batches/`);
  }

  /** Selects the row, confirms the AlertDialog and returns the DELETE response. */
  async delete(id: number): Promise<Response> {
    await this.rowById(id).click();
    await this.page.getByRole('button', { name: 'Xóa', exact: true }).click();
    await expect(
      this.page.getByRole('heading', { name: `Xóa lô in #${id}?` }),
    ).toBeVisible();
    return this.waitForApi('DELETE', `${API_BASE}/catalog/print-batches/${id}`, () =>
      this.page.getByRole('button', { name: 'Xác nhận xóa' }).click(),
    );
  }

  rowById(id: number): Locator {
    return this.page
      .getByRole('row')
      .filter({ has: this.page.getByRole('cell', { name: `#${id}`, exact: true }) })
      .first();
  }
}
