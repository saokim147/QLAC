import type { Locator, Response } from '@playwright/test';
import { BasePage } from './base.page';

export class AgentsPage extends BasePage {
  readonly codeInput = this.input('Mã đại lý *');
  readonly nameInput = this.input('Tên đại lý *');
  readonly contractNumberInput = this.input('Số hợp đồng');
  readonly newContractNumberInput = this.input('Số hợp đồng *');
  readonly reasonInput = this.input('Lý do *');
  readonly startsOnError = this.fieldError('Hiệu lực từ');
  readonly reasonError = this.fieldError('Lý do');
  readonly saveButton = this.dialog.getByRole('button', { name: 'Lưu đại lý' });
  readonly terminateSubmitButton = this.dialog.getByRole('button', { name: 'Chấm dứt hợp đồng' });

  hintOption(code: string): Locator {
    return this.hint.getByRole('button', { name: code });
  }

  addContractButton(code: string): Locator {
    return this.row(code).getByRole('button', { name: 'Thêm hợp đồng' });
  }

  terminateButton(code: string): Locator {
    return this.row(code).getByRole('button', { name: 'Chấm dứt' });
  }

  saveContract(): Promise<Response> {
    return this.clickForResponse('Lưu hợp đồng', 'POST', '/contracts');
  }

  submitTermination(): Promise<Response> {
    return this.clickForResponse('Chấm dứt hợp đồng', 'POST', '/terminate');
  }

  readonly addButton = this.page.getByRole('button', { name: 'Thêm đại lý' });
  readonly rows = this.page.getByTestId('agent-row');
  readonly hint = this.page.getByTestId('agent-hint');

  row(code: string): Locator {
    return this.rows.filter({ hasText: code });
  }

  search(text: string): Promise<void> {
    return this.page.getByLabel('Tìm đại lý').fill(text);
  }

  save(): Promise<Response> {
    return this.clickForResponse('Lưu đại lý', 'POST', '/custody/retail-agents');
  }
}
