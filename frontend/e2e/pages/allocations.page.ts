import { expect, type Locator, type Response } from '@playwright/test';
import { API_BASE, BasePage } from './base.page';

export interface AllocationLineFill {
  templateCode?: string;
  quantity: number;
  packagingUnitLabel?: string;
  serialFrom?: string;
  serialTo?: string;
}

export interface CreateAllocationInput {
  code: string;
  fromCustodianLabel?: string | RegExp;
  toCustodianLabel?: string | RegExp;
  lines: AllocationLineFill[];
}

export class AllocationsPage extends BasePage {
  readonly heading = this.page.getByRole('heading', { name: 'Cấp phát & Xác nhận giao nhận' });
  readonly codeInput = this.input('Mã phiếu cấp phát *');
  readonly fromCustodianSelect = this.input('Đơn vị cấp');
  readonly toCustodianSelect = this.input('Cấp cho đơn vị');
  readonly quantityInput = this.input('Số lượng dòng 1');
  readonly serialFromInput = this.input('Từ seri dòng 1');
  readonly serialToInput = this.input('Đến seri dòng 1');
  readonly receivingAgentInput = this.input('Mã đại lý nhận');
  readonly adjustReasonInput = this.input('Lý do điều chỉnh *');
  readonly adjustReasonError = this.fieldError('Lý do điều chỉnh');
  readonly quantityError = this.fieldError('Số lượng');
  readonly submitButton = this.dialog.getByRole('button', { name: 'Lập phiếu cấp phát' });
  readonly saveAdjustButton = this.dialog.getByRole('button', { name: 'Lưu điều chỉnh' });

  adjustButton(code: string): Locator {
    return this.allocationRow(code).getByRole('button', { name: 'Điều chỉnh' });
  }

  confirmButton(code: string): Locator {
    return this.allocationRow(code).getByRole('button', { name: 'Xác nhận nhận' });
  }

  level2Row(templateCode: string): Locator {
    return this.level2Rows.filter({ hasText: templateCode }).first();
  }

  level3Row(serialFrom: string): Locator {
    return this.level3Rows.filter({ hasText: serialFrom });
  }

  lineUnit(index: number): Locator {
    return this.page.getByTestId(`alloc-unit-${index}`);
  }

  submitStaleConfirmation(): Promise<Response> {
    return this.clickForResponse('Xác nhận đã nhận', 'POST', '/confirm');
  }

  readonly allTab = this.page.getByRole('tab', { name: 'Tất cả phiếu cấp phát' });
  readonly pendingTab = this.page.getByRole('tab', { name: /Chờ đơn vị tôi xác nhận/ });
  readonly createButton = this.page.getByRole('button', { name: 'Lập phiếu cấp phát' });
  readonly statusFilterSelect = this.page.getByLabel('Lọc trạng thái cấp phát');
  readonly sheetHeading = this.page.getByRole('heading', { name: 'Lập phiếu cấp phát ấn chỉ' });
  readonly allocationRows = this.page.getByTestId('allocation-level1-row');
  readonly level2Rows = this.page.getByTestId('allocation-level2-row');
  readonly level3Rows = this.page.getByTestId('allocation-level3-row');
  readonly adjustments = this.page.getByTestId('allocation-adjustment');
  readonly addLineButton = this.dialog.getByRole('button', { name: 'Thêm dòng' });
  readonly confirmAckButton = this.page.getByRole('button', { name: 'Xác nhận đã nhận' });
  readonly confirmedByInput = this.page.getByLabel('Người xác nhận nhận *');

  allocationRow(code: string): Locator {
    return this.allocationRows.filter({ hasText: code }).first();
  }

  confirmSheetHeading(code: string): Locator {
    return this.page.getByRole('heading', { name: new RegExp(`Xác nhận nhận ấn chỉ — ${code}`) });
  }

  async selectTab(tab: 'all' | 'pending' | 'confirmed'): Promise<void> {
    if (tab === 'confirmed') {
      await this.allTab.click();
      await this.selectOption(this.statusFilterSelect, 'Đã xác nhận (CONFIRMED)');
      return;
    }

    await (tab === 'all' ? this.allTab : this.pendingTab).click();
  }

  async openCreate(): Promise<void> {
    await this.createButton.click();
    await expect(this.sheetHeading).toBeVisible();
  }

  async fillAllocationForm(input: CreateAllocationInput): Promise<void> {
    await this.input('Mã phiếu cấp phát *').fill(input.code);
    if (input.fromCustodianLabel) {
      await this.selectOption(this.input('Đơn vị cấp'), input.fromCustodianLabel);
    }
    if (input.toCustodianLabel) {
      await this.selectOption(this.input('Cấp cho đơn vị'), input.toCustodianLabel);
    }

    for (let i = 0; i < input.lines.length; i++) {
      if (i > 0) {
        await this.addLineButton.click();
      }
      const line = input.lines[i];
      const idx = i + 1;
      if (line.templateCode) {
        await this.selectOption(
          this.input(`Mẫu ấn chỉ dòng ${idx}`),
          new RegExp(line.templateCode),
        );
      }
      await this.input(`Số lượng dòng ${idx}`).fill(String(line.quantity));
      if (line.packagingUnitLabel) {
        await this.selectOption(
          this.input(`Đơn vị đóng gói dòng ${idx}`),
          line.packagingUnitLabel,
        );
      }
      if (line.serialFrom !== undefined) {
        await this.input(`Từ seri dòng ${idx}`).fill(line.serialFrom);
      }
      if (line.serialTo !== undefined) {
        await this.input(`Đến seri dòng ${idx}`).fill(line.serialTo);
      }
    }
  }

  submit(): Promise<Response> {
    return this.clickForResponse('Lập phiếu cấp phát', 'POST', `${API_BASE}/custody/allocations`);
  }

  async openAdjust(code: string): Promise<void> {
    await this.adjustButton(code).click();
    await expect(
      this.page.getByRole('heading', { name: `Điều chỉnh phiếu cấp phát ${code}` }),
    ).toBeVisible();
  }

  submitAdjust(): Promise<Response> {
    return this.clickForResponse('Lưu điều chỉnh', 'POST', '/adjust');
  }

  async confirmAllocation(code: string, confirmedBy?: string): Promise<void> {
    await this.confirmButton(code).click();
    await expect(this.confirmSheetHeading(code)).toBeVisible();

    if (confirmedBy) {
      await this.confirmedByInput.fill(confirmedBy);
    }

    const [response] = await Promise.all([
      this.page.waitForResponse(
        (res) =>
          res.url().includes(`${API_BASE}/custody/allocations/`) &&
          res.url().endsWith('/confirm') &&
          res.request().method() === 'POST',
      ),
      this.confirmAckButton.click(),
    ]);
    expect(response.status()).toBe(204);
    await expect(this.confirmSheetHeading(code)).toBeHidden();
  }

  async expandAllocation(code: string): Promise<void> {
    await this.page.getByRole('button', { name: `Mở rộng phiếu cấp ${code}` }).click();
  }

  async expandTemplateGroup(allocationCode: string, templateCode: string): Promise<void> {
    await this.page
      .getByRole('button', { name: `Mở rộng nhóm ${templateCode} của ${allocationCode}` })
      .click();
  }
}