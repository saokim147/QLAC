import type { Locator, Response } from '@playwright/test';
import { API_BASE, BasePage } from './base.page';

export class DeclarationsPage extends BasePage {
  readonly createButton = this.page.getByRole('button', { name: 'Lập khai báo' });
  readonly rows = this.page.getByTestId('declaration-row');
  readonly serialMatches = this.page.getByTestId('serial-match');

  row(templateCode: string): Locator {
    return this.rows.filter({ hasText: templateCode }).first();
  }

  findSerial(serial: string): Promise<Response> {
    return this.waitForApi('GET', '/custody/serials', async () => {
      await this.page.getByLabel('Số seri cần tra cứu').fill(serial);
      await this.page.getByRole('button', { name: 'Tra cứu', exact: true }).click();
    });
  }

  match(templateCode: string): Locator {
    return this.serialMatches.filter({ hasText: templateCode });
  }

  submit(): Promise<Response> {
    return this.clickForResponse('Khai báo đã bán', 'POST', `${API_BASE}/custody/temporary-declarations`);
  }
}
