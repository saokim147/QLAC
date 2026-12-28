import { readFile } from 'node:fs/promises';
import { expect, type Locator, type Page, type Response } from '@playwright/test';

export const API_BASE = '/api/v1';

export function idFromEnvelope(body: unknown): number {
  if (body && typeof body === 'object' && 'data' in body && typeof body.data === 'number') {
    return body.data;
  }
  throw new Error(`Expected an ApiResponse<number> envelope, got: ${JSON.stringify(body)}`);
}

export interface CsvDownloadResult {
  filename: string;
  rawBytes: Buffer;
  text: string;
  hasUtf8Bom: boolean;
}

export class BasePage {
  readonly page: Page;
  readonly dialog: Locator;
  readonly cancelButton: Locator;
  readonly apiErrorBanner: Locator;
  readonly closeButton: Locator;
  readonly options: Locator;

  constructor(page: Page) {
    this.page = page;
    this.dialog = page.getByRole('dialog').last();
    this.cancelButton = this.dialog.getByRole('button', { name: 'Hủy' });
    this.apiErrorBanner = page.getByTestId('api-error-banner').last();
    this.closeButton = page.getByRole('button', { name: 'Đóng' });
    this.options = page.getByRole('option');
  }

  option(name: string | RegExp): Locator {
    return this.page.getByRole('option', { name });
  }

  suggestedRange(from: string, to: string): Locator {
    return this.dialog.getByRole('button', { name: new RegExp(`${from} → ${to}`) });
  }

  protected input(label: string): Locator {
    return this.dialog.getByLabel(label, { exact: true });
  }

  protected fieldByLabel(label: string | RegExp): Locator {
    return this.page
      .locator('[data-slot="field"]')
      .filter({ has: this.page.locator('[data-slot="field-label"]', { hasText: label }) })
      .first();
  }

  protected fieldError(label: string | RegExp): Locator {
    return this.fieldByLabel(label).locator('[data-slot="field-error"]');
  }

  async refill(input: Locator, value: string): Promise<void> {
    await expect(async () => {
      await input.fill(value);
      await expect(input).toHaveValue(value, { timeout: 500 });
    }).toPass();
  }

  protected async waitForApi(method: string, urlPart: string, action: () => Promise<void>): Promise<Response> {
    const [response] = await Promise.all([
      this.page.waitForResponse(
        (res) =>
          res.url().includes(`${API_BASE}/`) &&
          res.url().includes(urlPart) &&
          res.request().method() === method,
      ),
      action(),
    ]);
    return response;
  }

  protected clickForResponse(buttonName: string, method: string, urlPart: string): Promise<Response> {
    return this.waitForApi(method, urlPart, () =>
      this.dialog.getByRole('button', { name: buttonName }).click(),
    );
  }

  async cancel(): Promise<void> {
    await this.cancelButton.click();
    await expect(this.dialog).toBeHidden();
  }

  protected async selectOption(trigger: Locator, optionText: string | RegExp): Promise<void> {
    await trigger.scrollIntoViewIfNeeded();
    await trigger.click();
    const listbox = this.page.getByRole('listbox').last();
    await expect(listbox).toBeVisible();
    const option = listbox.getByRole('option', { name: optionText }).first();
    await expect(option).toBeVisible();
    await option.click();
    await expect(listbox).toBeHidden();
  }

  protected async triggerCsvDownload(button: Locator): Promise<CsvDownloadResult> {
    const [download] = await Promise.all([
      this.page.waitForEvent('download'),
      button.click(),
    ]);
    const filePath = await download.path();
    if (!filePath) {
      throw new Error('Playwright download returned null path.');
    }
    const rawBytes = await readFile(filePath);
    const hasUtf8Bom =
      rawBytes.length >= 3 && rawBytes[0] === 0xef && rawBytes[1] === 0xbb && rawBytes[2] === 0xbf;
    const text = rawBytes.toString('utf8');
    return {
      filename: download.suggestedFilename(),
      rawBytes,
      text,
      hasUtf8Bom,
    };
  }
}