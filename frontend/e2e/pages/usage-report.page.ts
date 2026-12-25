import type { Locator } from '@playwright/test';
import { BasePage } from './base.page';

export class UsageReportPage extends BasePage {
  readonly rows = this.page.getByTestId('usage-row');
  readonly exportButton = this.page.getByRole('button', { name: 'Xuất CSV' });

  figures(row: Locator): Promise<string[]> {
    return row.getByRole('cell').allInnerTexts().then((cells) => cells.slice(-7));
  }
}
