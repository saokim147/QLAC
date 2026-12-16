import { expect, type Locator, type Response } from '@playwright/test';
import { API_BASE, BasePage } from './base.page';

export interface ReceiptLineFill {
  printBatchId?: number;
  templateCode?: string;
  quantity?: number;
  packagingUnitLabel?: string;
  unitPrice?: number;
  serialFrom?: string;
  serialTo?: string;
}

export interface CreateReceiptInput {
  code: string;
  receivingCustodianLabel?: string | RegExp;
  attachmentRef?: string;
  lines: ReceiptLineFill[];
}

export class StockReceiptsPage extends BasePage {
  async openCreate(): Promise<void> {
    await this.page.getByRole('button', { name: 'Nhập kho mới' }).click();
    await expect(
      this.page.getByRole('heading', { name: 'Ghi nhận phiếu nhập kho ấn chỉ' }),
    ).toBeVisible();
  }

  async fillReceiptForm(input: CreateReceiptInput): Promise<void> {
    const dlg = this.dialog();
    await dlg.getByLabel('Mã phiếu nhập *', { exact: true }).fill(input.code);
    if (input.receivingCustodianLabel) {
      await this.selectOption(
        dlg.getByLabel('Đơn vị nhận kho', { exact: true }),
        input.receivingCustodianLabel,
      );
    }
    if (input.attachmentRef) {
      await dlg.getByLabel('Số chứng từ đính kèm', { exact: true }).fill(input.attachmentRef);
    }

    for (let i = 0; i < input.lines.length; i++) {
      if (i > 0) {
        await dlg.getByRole('button', { name: 'Thêm dòng' }).click();
      }
      const line = input.lines[i];
      const idx = i + 1;
      if (line.printBatchId != null) {
        await this.selectOption(
          dlg.getByLabel(`Lô in dòng ${idx}`, { exact: true }),
          new RegExp(`Lô #${line.printBatchId}\\b`),
        );
      } else if (line.templateCode) {
        await this.selectOption(
          dlg.getByLabel(`Mẫu ấn chỉ dòng ${idx}`, { exact: true }),
          new RegExp(line.templateCode),
        );
      }
      if (line.quantity != null) {
        await dlg.getByLabel(`Số lượng dòng ${idx}`, { exact: true }).fill(String(line.quantity));
      }
      if (line.packagingUnitLabel) {
        await this.selectOption(
          dlg.getByLabel(`Đơn vị đóng gói dòng ${idx}`, { exact: true }),
          line.packagingUnitLabel,
        );
      }
      if (line.unitPrice != null) {
        await dlg.getByLabel(`Đơn giá dòng ${idx}`, { exact: true }).fill(String(line.unitPrice));
      }
      if (line.serialFrom !== undefined) {
        await dlg.getByLabel(`Từ seri dòng ${idx}`, { exact: true }).fill(line.serialFrom);
      }
      if (line.serialTo !== undefined) {
        await dlg.getByLabel(`Đến seri dòng ${idx}`, { exact: true }).fill(line.serialTo);
      }
    }
  }

  /** Submits the open sheet and returns the POST response. */
  submit(): Promise<Response> {
    return this.clickForResponse('Ghi nhận nhập kho', 'POST', `${API_BASE}/custody/stock-receipts`);
  }

  receiptRow(code: string): Locator {
    return this.page.getByTestId('receipt-level1-row').filter({ hasText: code }).first();
  }

  async expandReceipt(code: string): Promise<void> {
    await this.page.getByRole('button', { name: `Mở rộng phiếu ${code}` }).click();
  }

  async expandTemplateGroup(receiptCode: string, templateCode: string): Promise<void> {
    await this.page
      .getByRole('button', { name: `Mở rộng nhóm ${templateCode} của ${receiptCode}` })
      .click();
  }

  level2Rows(): Locator {
    return this.page.getByTestId('receipt-level2-row');
  }

  level3Rows(): Locator {
    return this.page.getByTestId('receipt-level3-row');
  }
}
