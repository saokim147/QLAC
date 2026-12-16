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
  async selectTab(tab: 'all' | 'pending'): Promise<void> {
    const label =
      tab === 'all' ? 'Tất cả phiếu cấp phát' : /Chờ đơn vị tôi xác nhận/;
    await this.page.getByRole('tab', { name: label }).click();
  }

  async openCreate(): Promise<void> {
    await this.page.getByRole('button', { name: 'Lập phiếu cấp phát' }).click();
    await expect(
      this.page.getByRole('heading', { name: 'Lập phiếu cấp phát ấn chỉ' }),
    ).toBeVisible();
  }

  async fillAllocationForm(input: CreateAllocationInput): Promise<void> {
    const dlg = this.dialog();
    await dlg.getByLabel('Mã phiếu cấp phát *', { exact: true }).fill(input.code);
    if (input.fromCustodianLabel) {
      await this.selectOption(
        dlg.getByLabel('Đơn vị cấp', { exact: true }),
        input.fromCustodianLabel,
      );
    }
    if (input.toCustodianLabel) {
      await this.selectOption(
        dlg.getByLabel('Cấp cho đơn vị', { exact: true }),
        input.toCustodianLabel,
      );
    }

    for (let i = 0; i < input.lines.length; i++) {
      if (i > 0) {
        await dlg.getByRole('button', { name: 'Thêm dòng' }).click();
      }
      const line = input.lines[i];
      const idx = i + 1;
      if (line.templateCode) {
        await this.selectOption(
          dlg.getByLabel(`Mẫu ấn chỉ dòng ${idx}`, { exact: true }),
          new RegExp(line.templateCode),
        );
      }
      await dlg.getByLabel(`Số lượng dòng ${idx}`, { exact: true }).fill(String(line.quantity));
      if (line.packagingUnitLabel) {
        await this.selectOption(
          dlg.getByLabel(`Đơn vị đóng gói dòng ${idx}`, { exact: true }),
          line.packagingUnitLabel,
        );
      }
      if (line.serialFrom !== undefined) {
        await dlg.getByLabel(`Từ seri dòng ${idx}`, { exact: true }).fill(line.serialFrom);
      }
      if (line.serialTo !== undefined) {
        await dlg.getByLabel(`Đến seri dòng ${idx}`, { exact: true }).fill(line.serialTo);
      }
    }
  }

  /** Submits the open Create sheet and returns the POST response. */
  submit(): Promise<Response> {
    return this.clickForResponse('Lập phiếu cấp phát', 'POST', `${API_BASE}/custody/allocations`);
  }

  level2Rows(): Locator {
    return this.page.getByTestId('allocation-level2-row');
  }

  level3Rows(): Locator {
    return this.page.getByTestId('allocation-level3-row');
  }

  allocationRow(code: string): Locator {
    return this.page.getByTestId('allocation-level1-row').filter({ hasText: code }).first();
  }

  async confirmAllocation(code: string, confirmedBy?: string): Promise<void> {
    await this.allocationRow(code).getByRole('button', { name: 'Xác nhận nhận' }).click();
    await expect(
      this.page.getByRole('heading', { name: new RegExp(`Xác nhận nhận ấn chỉ — ${code}`) }),
    ).toBeVisible();

    if (confirmedBy) {
      await this.page.getByLabel('Người xác nhận nhận *').fill(confirmedBy);
    }

    const [response] = await Promise.all([
      this.page.waitForResponse(
        (res) =>
          res.url().includes(`${API_BASE}/custody/allocations/`) &&
          res.url().endsWith('/confirm') &&
          res.request().method() === 'POST',
      ),
      this.page.getByRole('button', { name: 'Xác nhận đã nhận' }).click(),
    ]);
    expect(response.status()).toBe(204);
    await expect(
      this.page.getByRole('heading', { name: new RegExp(`Xác nhận nhận ấn chỉ — ${code}`) }),
    ).toBeHidden();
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
