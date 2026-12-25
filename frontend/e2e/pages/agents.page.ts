import type { Locator, Response } from '@playwright/test';
import { BasePage } from './base.page';

export class AgentsPage extends BasePage {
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
