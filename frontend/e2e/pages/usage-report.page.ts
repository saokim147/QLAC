import type { Locator } from '@playwright/test';
import { BasePage, type CsvDownloadResult } from './base.page';

export class UsageReportPage extends BasePage {
  row(templateCode: string): Locator {
    return this.rows.filter({ hasText: templateCode });
  }

  exportCsv(): Promise<CsvDownloadResult> {
    return this.triggerCsvDownload(this.exportButton);
  }

  readonly rows = this.page.getByTestId('usage-row');
  readonly exportButton = this.page.getByRole('button', { name: 'Xuất CSV' });

  figures(row: Locator): Promise<string[]> {
    return row.getByRole('cell').allInnerTexts().then((cells) => cells.slice(-9));
  }
}
