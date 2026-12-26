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

  constructor(page: Page) {
    this.page = page;
    this.dialog = page.getByRole('dialog').last();
    this.cancelButton = this.dialog.getByRole('button', { name: 'Hủy' });
    this.apiErrorBanner = page.getByTestId('api-error-banner').last();
  }

  input(label: string): Locator {
    return this.dialog.getByLabel(label, { exact: true });
  }

  fieldByLabel(label: string | RegExp): Locator {
    return this.page
      .locator('[data-slot="field"]')
      .filter({ has: this.page.locator('[data-slot="field-label"]', { hasText: label }) })
      .first();
  }

  fieldError(label: string | RegExp): Locator {
    return this.fieldByLabel(label).locator('[data-slot="field-error"]');
  }

  async openDetail(row: Locator): Promise<void> {
    await row.getByRole('cell').first().dblclick();
    await expect(this.dialog).toBeVisible();
  }

  async closeDetail(): Promise<void> {
    await this.page.keyboard.press('Escape');
    await expect(this.page.getByRole('dialog')).toHaveCount(0);
  }

  async waitForApi(method: string, urlPart: string, action: () => Promise<void>): Promise<Response> {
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

  clickForResponse(buttonName: string, method: string, urlPart: string): Promise<Response> {
    return this.waitForApi(method, urlPart, () =>
      this.dialog.getByRole('button', { name: buttonName }).click(),
    );
  }

  async submitExpectingFieldErrors(buttonName: string | RegExp): Promise<void> {
    await this.dialog.getByRole('button', { name: buttonName }).click();
  }

  async cancel(): Promise<void> {
    await this.cancelButton.click();
    await expect(this.dialog).toBeHidden();
  }

  async selectOption(trigger: Locator, optionText: string | RegExp): Promise<void> {
    await trigger.scrollIntoViewIfNeeded();
    await trigger.click();
    const listbox = this.page.getByRole('listbox').last();
    await expect(listbox).toBeVisible();
    const option = listbox.getByRole('option', { name: optionText }).first();
    await expect(option).toBeVisible();
    await option.click();
    await expect(listbox).toBeHidden();
  }

  async triggerCsvDownload(button: Locator): Promise<CsvDownloadResult> {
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