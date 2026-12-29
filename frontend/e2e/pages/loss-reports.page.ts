import type { Locator, Response } from '@playwright/test';
import { API_BASE, BasePage } from './base.page';

export class LossReportsPage extends BasePage {
  readonly createButton = this.page.getByRole('button', { name: 'Lập phiếu', exact: true });
  readonly kindInput = this.input('Loại phiếu');
  readonly templateInput = this.input('Mẫu ấn chỉ dòng 1');
  readonly serialFromInput = this.input('Từ seri dòng 1');
  readonly serialToInput = this.input('Đến seri dòng 1');
  readonly reasonInput = this.input('Lý do *');
  readonly rows = this.page.getByTestId('loss-report-row');

  row(reason: string): Locator {
    return this.rows.filter({ hasText: reason });
  }

  approveButton(reason: string): Locator {
    return this.row(reason).getByRole('button', { name: 'Duyệt' });
  }

  rejectButton(reason: string): Locator {
    return this.row(reason).getByRole('button', { name: 'Từ chối' });
  }

  async chooseKind(label: string): Promise<void> {
    await this.selectOption(this.kindInput, label);
  }

  async chooseTemplate(templateCode: string): Promise<void> {
    await this.selectOption(this.templateInput, new RegExp(templateCode));
  }

  submit(): Promise<Response> {
    return this.clickForResponse('Lập phiếu', 'POST', `${API_BASE}/custody/loss-reports`);
  }

  confirmApproval(): Promise<Response> {
    return this.clickForResponse('Duyệt', 'POST', '/approve');
  }

  confirmRejection(): Promise<Response> {
    return this.clickForResponse('Từ chối', 'POST', '/reject');
  }
}
