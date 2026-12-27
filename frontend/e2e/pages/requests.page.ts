import { expect, type Locator, type Response } from '@playwright/test';
import { API_BASE, BasePage } from './base.page';

export class RequestsPage extends BasePage {
  readonly receivingAgentInput = this.input('Mã đại lý nhận');
  readonly reasonError = this.fieldError('Lý do');
  readonly refuseButton = this.dialog.getByRole('button', { name: 'Từ chối' });

  withdrawButton(code: string): Locator {
    return this.row(code).getByRole('button', { name: 'Rút đề nghị' });
  }

  allocateButton(code: string): Locator {
    return this.row(code).getByRole('button', { name: 'Cấp phát' });
  }

  usageLink(unitLabel: string): Locator {
    return this.page.getByRole('link', { name: `Xem tình hình sử dụng của ${unitLabel}` });
  }

  readonly pendingTab = this.page.getByRole('tab', { name: /Chờ đơn vị tôi duyệt/ });
  readonly allTab = this.page.getByRole('tab', { name: 'Tất cả đề nghị' });
  readonly submitButton = this.page.getByRole('button', { name: 'Lập đề nghị' });
  readonly rows = this.page.getByTestId('request-row');
  readonly details = this.page.getByTestId('request-detail-row');
  readonly answeredRequest = this.page.getByTestId('answered-request');

  row(code: string): Locator {
    return this.rows.filter({ hasText: code }).first();
  }

  async submit(input: { code: string; agentCode: string; templateCode: string; quantity: number }): Promise<Response> {
    await this.submitButton.click();
    await this.input('Mã đề nghị *').fill(input.code);
    await this.input('Mã đại lý nhận').fill(input.agentCode);
    await this.selectOption(this.input('Mẫu ấn chỉ dòng 1'), new RegExp(input.templateCode));
    await this.input('Số lượng dòng 1').fill(String(input.quantity));
    return this.clickForResponse('Gửi đề nghị', 'POST', `${API_BASE}/custody/allocation-requests`);
  }

  async openStep(code: string, buttonName: string): Promise<void> {
    await this.row(code).getByRole('button', { name: buttonName, exact: true }).click();
    await expect(this.dialog).toContainText(code);
  }

  async close(buttonName: 'Từ chối' | 'Rút đề nghị', reason: string): Promise<Response> {
    await this.input('Lý do *').fill(reason);
    return this.clickForResponse(buttonName, 'POST', buttonName === 'Từ chối' ? '/reject' : '/withdraw');
  }

  async expand(code: string): Promise<void> {
    await this.page.getByRole('button', { name: `Mở rộng đề nghị ${code}` }).click();
  }
}
