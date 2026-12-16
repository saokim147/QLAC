import { expect, type Locator, type Response } from '@playwright/test';
import { API_BASE, BasePage, idFromEnvelope } from './base.page';

export interface CreateTemplateInput {
  code: string;
  version?: number;
  name: string;
  promulgationDecision: string;
  lineOfBusiness?: string;
  insuredObject?: string;
  distributionUnitLabel?: string;
  managementUnitLabel?: string;
  ownershipScope?: 'HQ_SHARED' | 'BRANCH_LOCKED';
  ownerUnitLabel?: string;
  trackingMode: 'SERIALIZED' | 'QUANTITY';
  serialSchemaLabel?: string | RegExp;
  plyCount?: number;
  contentMode?: 'WITH_CONTENT' | 'BLANK';
}

export class TemplatesPage extends BasePage {
  async openCreate(): Promise<void> {
    await this.page.getByRole('button', { name: 'Thêm mới' }).click();
    await expect(this.page.getByRole('heading', { name: 'Thêm mới mẫu ấn chỉ' })).toBeVisible();
  }

  async fillForm(input: CreateTemplateInput): Promise<void> {
    const dlg = this.dialog();
    await dlg.getByLabel('Mã mẫu ấn chỉ *', { exact: true }).fill(input.code);
    if (input.version != null) {
      await dlg.getByLabel('Phiên bản *', { exact: true }).fill(String(input.version));
    }
    await dlg.getByLabel('Tên mẫu ấn chỉ *', { exact: true }).fill(input.name);
    await dlg.getByLabel('Quyết định ban hành *', { exact: true }).fill(input.promulgationDecision);
    if (input.lineOfBusiness !== undefined) {
      await dlg.getByLabel('Nghiệp vụ bảo hiểm', { exact: true }).fill(input.lineOfBusiness);
    }
    if (input.insuredObject !== undefined) {
      await dlg.getByLabel('Đối tượng bảo hiểm', { exact: true }).fill(input.insuredObject);
    }
    if (input.distributionUnitLabel) {
      await this.selectOption(
        dlg.getByLabel('Đơn vị phân phối', { exact: true }),
        input.distributionUnitLabel,
      );
    }
    if (input.managementUnitLabel) {
      await this.selectOption(
        dlg.getByLabel('Đơn vị quản lý', { exact: true }),
        input.managementUnitLabel,
      );
    }
    if (input.ownershipScope) {
      await this.selectOption(
        dlg.getByLabel('Phạm vi sở hữu', { exact: true }),
        input.ownershipScope,
      );
      if (input.ownershipScope === 'BRANCH_LOCKED' && input.ownerUnitLabel) {
        await this.selectOption(
          dlg.getByLabel('Đơn vị sở hữu', { exact: true }),
          input.ownerUnitLabel,
        );
      }
    }

    await this.selectOption(dlg.getByTestId('tpl-tracking-mode'), input.trackingMode);
    if (input.trackingMode === 'SERIALIZED' && input.serialSchemaLabel) {
      await this.selectOption(dlg.getByTestId('tpl-serial-schema'), input.serialSchemaLabel);
    }
    if (input.plyCount != null) {
      await dlg.getByLabel('Số liên *', { exact: true }).fill(String(input.plyCount));
    }
    if (input.contentMode) {
      await this.selectOption(dlg.getByLabel('Kiểu nội dung', { exact: true }), input.contentMode);
    }
  }

  /**
   * Creates a template via the UI sheet and returns its newly assigned backend ID.
   */
  async createTemplate(input: CreateTemplateInput): Promise<number> {
    await this.openCreate();
    await this.fillForm(input);
    const response = await this.create();
    expect(response.status()).toBe(201);
    const templateId = idFromEnvelope(await response.json());
    await expect(this.page.getByRole('heading', { name: 'Thêm mới mẫu ấn chỉ' })).toBeHidden();
    await expect(this.rowByCode(input.code)).toBeVisible();
    return templateId;
  }

  /** Submits the open Create sheet and returns the POST response. */
  create(): Promise<Response> {
    return this.clickForResponse('Tạo mẫu ấn chỉ', 'POST', `${API_BASE}/catalog/certificate-templates`);
  }

  /** Opens the Edit sheet on `code` (double-click) and returns the PUT response of saving it. */
  async edit(code: string, patch: Record<string, string>): Promise<Response> {
    await this.doubleClickRow(code);
    const dlg = this.dialog();
    for (const [label, value] of Object.entries(patch)) {
      await dlg.getByLabel(label, { exact: true }).fill(value);
    }
    return this.clickForResponse('Lưu thay đổi', 'PUT', `${API_BASE}/catalog/certificate-templates/`);
  }

  field(label: string): Locator {
    return this.input(label);
  }

  rowByCode(code: string): Locator {
    return this.page.locator('tbody tr').filter({ hasText: code }).first();
  }

  async doubleClickRow(code: string): Promise<void> {
    await this.rowByCode(code).dblclick();
  }

  async retireTemplate(code: string): Promise<void> {
    await this.rowByCode(code).click();
    await this.page.getByRole('button', { name: 'Ngưng sử dụng' }).click();
    await expect(this.page.getByRole('heading', { name: 'Ngưng sử dụng mẫu ấn chỉ?' })).toBeVisible();
    const [response] = await Promise.all([
      this.page.waitForResponse(
        (res) =>
          res.url().includes(`${API_BASE}/catalog/certificate-templates/`) &&
          res.request().method() === 'DELETE',
      ),
      this.page.getByRole('button', { name: 'Xác nhận ngưng sử dụng' }).click(),
    ]);
    expect(response.status()).toBe(204);
  }

  // --- Server-side paging ---
  rows(): Locator {
    return this.page.locator('tbody tr');
  }

  footer(): Locator {
    return this.page.getByText(/^Hiển thị /);
  }

  /** Asserts the footer "Hiển thị <from>–<to> / <total> mẫu ấn chỉ". */
  async expectRows(from: number, to: number, total: number): Promise<void> {
    await expect(this.footer()).toHaveText(`Hiển thị ${from}–${to} / ${total} mẫu ấn chỉ`);
  }

  async currentRange(): Promise<{ from: number; to: number; total: number }> {
    const text = await this.footer().innerText();
    const match = /^Hiển thị (\d+)–(\d+) \/ (\d+)/.exec(text);
    if (!match) throw new Error(`Unexpected footer: ${text}`);
    return { from: Number(match[1]), to: Number(match[2]), total: Number(match[3]) };
  }

  async setPageSize(size: number): Promise<void> {
    await this.selectOption(this.page.getByLabel('Số dòng mỗi trang'), `${size} dòng / trang`);
  }

  pagerButton(name: string | RegExp): Locator {
    return this.page.getByRole('navigation', { name: 'Chọn trang' }).getByRole('button', { name });
  }

  /** Ids of the rows on the current page, in display order. */
  async rowIds(): Promise<number[]> {
    return (await this.rows().allInnerTexts()).map((text) => {
      const match = /^#(\d+)/.exec(text);
      if (!match) throw new Error(`Row without an id cell: ${text}`);
      return Number(match[1]);
    });
  }
}
