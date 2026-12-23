import { expect, type Locator, type Response } from '@playwright/test';
import { API_BASE, BasePage, type CsvDownloadResult } from './base.page';

export class RecallsPage extends BasePage {
  // --- Locators ---
  readonly allTab = this.page.getByRole('tab', { name: 'Tất cả phiếu thu hồi' });
  readonly pendingTab = this.page.getByRole('tab', { name: /Chờ đơn vị tôi xử lý/ });
  readonly createButton = this.page.getByRole('button', { name: 'Lập phiếu thu hồi' });
  readonly rows = this.page.getByTestId('recall-row');
  readonly returnAttempts = this.page.getByTestId('recall-return-attempt');
  readonly exportCsvButton = this.page.getByRole('button', { name: 'Xuất CSV' });

  // --- Parameterized locators ---
  row(code: string): Locator {
    return this.rows.filter({ hasText: code }).first();
  }

  // --- Actions ---
  async create(input: {
    code: string;
    fromLabel: RegExp;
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
