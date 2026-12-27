import { expect, type Locator, type Response } from '@playwright/test';
import { API_BASE, BasePage, type CsvDownloadResult } from './base.page';

export class RecallsPage extends BasePage {
  readonly serialFromInput = this.input('Từ seri dòng 1');
  readonly serialToInput = this.input('Đến seri dòng 1');
  readonly shortReasonInput = this.input('Lý do trả thiếu *');
  readonly shortReasonError = this.fieldError('Lý do trả thiếu');
  readonly reasonInput = this.input('Lý do *');
  readonly returnSubmitButton = this.dialog.getByRole('button', { name: 'Trả ấn chỉ' });

  cancelRecallButton(code: string): Locator {
    return this.row(code).getByRole('button', { name: 'Hủy phiếu' });
  }

  returnButton(code: string): Locator {
    return this.row(code).getByRole('button', { name: 'Trả ấn chỉ' });
  }

  submitSendBack(): Promise<Response> {
    return this.clickForResponse('Trả lại phiếu', 'POST', '/send-back');
  }

  submitConfirmation(): Promise<Response> {
    return this.clickForResponse('Xác nhận đã nhận', 'POST', '/confirm');
  }

  readonly allTab = this.page.getByRole('tab', { name: 'Tất cả phiếu thu hồi' });
  readonly pendingTab = this.page.getByRole('tab', { name: /Chờ đơn vị tôi xử lý/ });
  readonly createButton = this.page.getByRole('button', { name: 'Lập phiếu thu hồi' });
  readonly rows = this.page.getByTestId('recall-row');
  readonly returnAttempts = this.page.getByTestId('recall-return-attempt');
  readonly exportCsvButton = this.page.getByRole('button', { name: 'Xuất CSV' });

  row(code: string): Locator {
    return this.rows.filter({ hasText: code }).first();
  }

  async create(input: {
    code: string;
    fromLabel: string;
    templateCode: string;
    quantity: number;
    reason: string;
  }): Promise<Response> {
    await this.createButton.click();
    await this.input('Mã phiếu thu hồi *').fill(input.code);
    await this.selectOption(this.input('Thu hồi từ đơn vị'), input.fromLabel);
    await this.selectOption(this.input('Mẫu ấn chỉ dòng 1'), new RegExp(input.templateCode));
    await this.input('Số lượng dòng 1').fill(String(input.quantity));
    await this.input('Lý do thu hồi *').fill(input.reason);
    return this.clickForResponse('Gửi yêu cầu thu hồi', 'POST', `${API_BASE}/custody/recalls`);
  }

  async openStep(code: string, buttonName: string): Promise<void> {
    await this.row(code).getByRole('button', { name: buttonName, exact: true }).click();
    await expect(this.dialog).toContainText(code);
  }

  submitReturn(): Promise<Response> {
    return this.clickForResponse('Trả ấn chỉ', 'POST', '/return');
  }

  async expand(code: string): Promise<void> {
    await this.page.getByRole('button', { name: `Mở rộng phiếu thu hồi ${code}` }).click();
  }

  exportCsv(): Promise<CsvDownloadResult> {
    return this.triggerCsvDownload(this.exportCsvButton);
  }
}
