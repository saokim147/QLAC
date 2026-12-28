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

const SCOPE_LABELS = { HQ_SHARED: 'Dùng chung', BRANCH_LOCKED: 'Riêng đơn vị' };
const TRACKING_LABELS = { SERIALIZED: 'Theo seri', QUANTITY: 'Theo số lượng' };
const CONTENT_LABELS = { WITH_CONTENT: 'In sẵn', BLANK: 'Phôi trắng' };

export class TemplatesPage extends BasePage {
  readonly form = this.page.getByTestId('template-form');
  readonly formCancelButton = this.form.getByRole('button', { name: 'Hủy' });
  readonly imageDropzone = this.form.locator('input[type="file"]');
  readonly codeInput = this.input('Mã mẫu *');
  readonly codeField = this.fieldByLabel('Mã mẫu *');
  readonly codeError = this.fieldError('Mã mẫu *');
  readonly createSubmitButton = this.form.getByRole('button', { name: 'Tạo mẫu' });
  readonly saveChangesButton = this.page.getByRole('button', { name: 'Lưu thay đổi' });
  readonly editButton = this.page.getByRole('button', { name: 'Sửa' });
  readonly trackingModeSelect = this.page.getByTestId('tpl-tracking-mode');
  readonly serialSchemaSelect = this.page.getByTestId('tpl-serial-schema');
  readonly searchInput = this.page.getByLabel('Tìm theo mã hoặc tên mẫu');
  readonly resetSearchButton = this.page.getByRole('button', { name: 'Tìm mới' });
  readonly sortByIdButton = this.page.getByRole('button', { name: 'ID', exact: true });
  readonly createButton = this.page.getByRole('button', { name: 'Thêm mới' });
  readonly createSheetHeading = this.page.getByRole('heading', { name: 'Thêm mẫu ấn chỉ' });
  readonly retireButton = this.page.getByRole('button', { name: 'Ngưng sử dụng' });
  readonly retireConfirmHeading = this.page.getByRole('heading', {
    name: 'Ngưng sử dụng mẫu ấn chỉ?',
  });
  readonly retireConfirmButton = this.page.getByRole('button', { name: 'Xác nhận ngưng sử dụng' });
  readonly rows = this.page.locator('tbody tr');
  readonly footer = this.page.getByText(/^Hiển thị /);
  readonly pageSizeSelect = this.page.getByLabel('Số dòng mỗi trang');
  readonly pager = this.page.getByRole('navigation', { name: 'Chọn trang' });

  protected override input(label: string): Locator {
    return this.form.getByLabel(label, { exact: true });
  }

  override async cancel(): Promise<void> {
    await this.formCancelButton.click();
    await expect(this.form).toBeHidden();
  }

  rowByCode(code: string): Locator {
    return this.rows.filter({ hasText: code }).first();
  }

  get nextPageButton(): Locator {
    return this.pager.getByRole('button', { name: 'Trang sau' });
  }

  get previousPageButton(): Locator {
    return this.pager.getByRole('button', { name: 'Trang trước' });
  }

  pageButton(pageNumber: number): Locator {
    return this.pager.getByRole('button', { name: new RegExp(`^${pageNumber}$`) });
  }

  async openCreate(): Promise<void> {
    await this.createButton.click();
    await expect(this.createSheetHeading).toBeVisible();
  }

  async fillForm(input: CreateTemplateInput): Promise<void> {
    await this.input('Mã mẫu *').fill(input.code);
    if (input.version != null) {
      await this.input('Phiên bản *').fill(String(input.version));
    }
    await this.input('Tên mẫu *').fill(input.name);
    await this.input('QĐ ban hành *').fill(input.promulgationDecision);
    if (input.lineOfBusiness !== undefined) {
      await this.input('Nghiệp vụ').fill(input.lineOfBusiness);
    }
    if (input.insuredObject !== undefined) {
      await this.input('Đối tượng').fill(input.insuredObject);
    }
    if (input.distributionUnitLabel) {
      await this.selectOption(this.input('Đơn vị phân phối'), input.distributionUnitLabel);
    }
    if (input.managementUnitLabel) {
      await this.selectOption(this.input('Đơn vị quản lý'), input.managementUnitLabel);
    }
    if (input.ownershipScope) {
      await this.selectOption(this.input('Phạm vi'), SCOPE_LABELS[input.ownershipScope]);
      if (input.ownershipScope === 'BRANCH_LOCKED' && input.ownerUnitLabel) {
        await this.selectOption(this.input('Đơn vị sở hữu'), input.ownerUnitLabel);
      }
    }

    await this.selectOption(this.form.getByTestId('tpl-tracking-mode'), TRACKING_LABELS[input.trackingMode]);
    if (input.trackingMode === 'SERIALIZED' && input.serialSchemaLabel) {
      await this.selectOption(this.form.getByTestId('tpl-serial-schema'), input.serialSchemaLabel);
    }
    if (input.plyCount != null) {
      await this.input('Số liên *').fill(String(input.plyCount));
    }
    if (input.contentMode) {
      await this.selectOption(this.input('Nội dung'), CONTENT_LABELS[input.contentMode]);
    }
  }

  async createTemplate(input: CreateTemplateInput): Promise<number> {
    await this.openCreate();
    await this.fillForm(input);
    const response = await this.create();
    expect(response.status()).toBe(201);
    const templateId = idFromEnvelope(await response.json());
    await expect(this.createSheetHeading).toBeHidden();
    await expect(this.rowByCode(input.code)).toBeVisible();
    return templateId;
  }

  create(): Promise<Response> {
    return this.waitForApi('POST', `${API_BASE}/catalog/certificate-templates`, () =>
      this.createSubmitButton.click(),
    );
  }

  async rename(code: string, name: string): Promise<Response> {
    await this.doubleClickRow(code);
    await this.input('Tên mẫu *').fill(name);
    return this.clickForResponse('Lưu thay đổi', 'PUT', `${API_BASE}/catalog/certificate-templates/`);
  }

  async doubleClickRow(code: string): Promise<void> {
    await this.rowByCode(code).dblclick();
  }

  async retireTemplate(code: string): Promise<void> {
    await this.rowByCode(code).click();
    await this.retireButton.click();
    await expect(this.retireConfirmHeading).toBeVisible();
    const response = await this.waitForApi(
      'DELETE',
      `${API_BASE}/catalog/certificate-templates/`,
      () => this.retireConfirmButton.click(),
    );
    expect(response.status()).toBe(204);
  }

  async expectRows(from: number, to: number, total: number): Promise<void> {
    await expect(this.footer).toHaveText(`Hiển thị ${from}-${to} / ${total} mẫu ấn chỉ`);
  }

  async currentRange(): Promise<{ from: number; to: number; total: number }> {
    const text = await this.footer.innerText();
    const match = /^Hiển thị (\d+)-(\d+) \/ (\d+)/.exec(text);
    if (!match) throw new Error(`Unexpected footer: ${text}`);
    const from = Number(match[1]);
    const to = Number(match[2]);
    const total = Number(match[3]);
    return { from, to, total };
  }

  async setPageSize(size: number): Promise<void> {
    await this.selectOption(this.pageSizeSelect, `${size} dòng / trang`);
  }

  async rowIds(): Promise<number[]> {
    return (await this.rows.allInnerTexts()).map((text) => {
      const match = /^#(\d+)/.exec(text);
      if (!match) throw new Error(`Row without an id cell: ${text}`);
      return Number(match[1]);
    });
  }
}