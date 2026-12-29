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
  receivingCustodianLabel?: string | RegExp;
  attachmentRef?: string;
  lines: ReceiptLineFill[];
}

export class StockReceiptsPage extends BasePage {
  readonly form = this.page.getByTestId('receipt-form');
  readonly formCancelButton = this.form.getByRole('button', { name: 'Hủy' });
  readonly submitButton = this.form.getByRole('button', { name: 'Nhập kho', exact: true });
  readonly custodianSelect = this.input('Đơn vị nhận');
  readonly batchSelect = this.input('Lô in dòng 1');
  readonly templateSelect = this.input('Mẫu ấn chỉ dòng 1');
  readonly quantityInput = this.input('Số lượng dòng 1');
  readonly serialFromInput = this.input('Từ seri dòng 1');
  readonly serialToInput = this.input('Đến seri dòng 1');

  protected override input(label: string): Locator {
    return this.form.getByLabel(label, { exact: true });
  }

  override async cancel(): Promise<void> {
    await this.formCancelButton.click();
    await expect(this.form).toBeHidden();
  }

  level2Row(templateCode: string): Locator {
    return this.level2Rows.filter({ hasText: templateCode }).first();
  }

  level3Row(serialFrom: string): Locator {
    return this.level3Rows.filter({ hasText: serialFrom });
  }

  lineUnit(index: number): Locator {
    return this.page.getByTestId(`receipt-unit-${index}`);
  }

  branchLockWarning(index: number): Locator {
    return this.page.getByTestId(`branch-lock-warning-${index}`);
  }

  readonly createButton = this.page.getByRole('button', { name: 'Nhập kho mới' });
  readonly createHeading = this.page.getByRole('heading', {
    name: 'Nhập kho mới',
  });
  readonly savedToast = this.page.locator('[data-sonner-toast]').filter({ hasText: 'Đã lưu phiếu nhập' }).first();
  readonly receiptRows = this.page.getByTestId('receipt-level1-row');
  readonly level2Rows = this.page.getByTestId('receipt-level2-row');
  readonly level3Rows = this.page.getByTestId('receipt-level3-row');
  readonly addLineButton = this.form.getByRole('button', { name: 'Thêm dòng' });

  receiptRow(code: string): Locator {
    return this.receiptRows.filter({ hasText: code }).first();
  }

  async openCreate(): Promise<void> {
    await this.createButton.click();
    await expect(this.createHeading).toBeVisible();
  }

  async fillReceiptForm(input: CreateReceiptInput): Promise<void> {
    if (input.receivingCustodianLabel) {
      await this.selectOption(this.input('Đơn vị nhận'), input.receivingCustodianLabel);
    }
    if (input.attachmentRef) {
      await this.input('Số chứng từ').fill(input.attachmentRef);
    }

    for (let i = 0; i < input.lines.length; i++) {
      if (i > 0) {
        await this.addLineButton.click();
      }
      const line = input.lines[i];
      const idx = i + 1;
      if (line.printBatchId != null) {
        await this.selectOption(
          this.input(`Lô in dòng ${idx}`),
          new RegExp(`Lô #${line.printBatchId}\\b`),
        );
      } else if (line.templateCode) {
        await this.selectOption(this.input(`Mẫu ấn chỉ dòng ${idx}`), new RegExp(line.templateCode));
      }
      if (line.quantity != null) {
        await this.input(`Số lượng dòng ${idx}`).fill(String(line.quantity));
      }
      if (line.packagingUnitLabel) {
        await this.selectOption(this.input(`Đơn vị đóng gói dòng ${idx}`), line.packagingUnitLabel);
      }
      if (line.unitPrice != null) {
        await this.input(`Đơn giá dòng ${idx}`).fill(String(line.unitPrice));
      }
      if (line.serialFrom !== undefined) {
        await this.input(`Từ seri dòng ${idx}`).fill(line.serialFrom);
      }
      if (line.serialTo !== undefined) {
        await this.input(`Đến seri dòng ${idx}`).fill(line.serialTo);
      }
    }
  }

  submit(): Promise<Response> {
    return this.waitForApi('POST', `${API_BASE}/custody/stock-receipts`, () => this.submitButton.click());
  }

  async expandReceipt(code: string): Promise<void> {
    await this.page.getByRole('button', { name: `Mở rộng phiếu ${code}` }).click();
  }

  async expandTemplateGroup(receiptCode: string, templateCode: string): Promise<void> {
    await this.page
      .getByRole('button', { name: `Mở rộng nhóm ${templateCode} của ${receiptCode}` })
      .click();
  }
}