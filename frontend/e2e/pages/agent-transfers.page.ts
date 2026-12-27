import type { Locator, Response } from '@playwright/test';
import { BasePage } from './base.page';

export class AgentTransfersPage extends BasePage {
  readonly agentInput = this.input('Đại lý *');
  readonly codeInput = this.input('Mã phiếu *');
  readonly serialToInput = this.input('Đến seri dòng 1');
  readonly handOutSubmitButton = this.dialog.getByRole('button', { name: 'Giao cho đại lý' });

  declareSoldButton(agentCode: string): Locator {
    return this.held(agentCode).getByRole('button', { name: 'Khai báo đã bán' });
  }

  takeBackButton(agentCode: string): Locator {
    return this.held(agentCode).getByRole('button', { name: 'Nhận lại' });
  }

  readonly handOutButton = this.page.getByRole('button', { name: 'Giao cho đại lý' });
  readonly heldRows = this.page.getByTestId('agent-stock-row');
  readonly transferRows = this.page.getByTestId('agent-transfer-row');

  held(agentCode: string): Locator {
    return this.heldRows.filter({ hasText: agentCode });
  }

  transfer(code: string): Locator {
    return this.transferRows.filter({ hasText: code });
  }

  pickAgent(agentCode: string): Promise<void> {
    return this.dialog.getByRole('button', { name: agentCode }).click();
  }

  async fillSerials(templateCode: string, from: string, to: string): Promise<void> {
    await this.selectOption(this.input('Mẫu ấn chỉ dòng 1'), new RegExp(templateCode));
    await this.input('Từ seri dòng 1').fill(from);
    await this.input('Đến seri dòng 1').fill(to);
  }

  submit(buttonName: 'Giao cho đại lý' | 'Nhận lại'): Promise<Response> {
    return this.clickForResponse(buttonName, 'POST', '/custody/agent-transfers');
  }
}
