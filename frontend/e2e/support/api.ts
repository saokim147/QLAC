import { expect, type APIResponse, type Page, type Response } from '@playwright/test';
import { API_BASE, idFromEnvelope } from '../pages/base.page';

interface StockLine {
  templateId: number;
  packagingUnitId: number;
  quantity: number;
  serialFrom?: string;
  serialTo?: string;
}

interface StockReceipt {
  receivingCustodianId: number;
  receivedOn: string;
  lines: (StockLine & { unitPrice: number; printBatchId?: number })[];
}

interface Allocation {
  fromCustodianId: number;
  toCustodianId: number;
  allocatedOn: string;
  receivingAgentCode?: string;
  lines: StockLine[];
}

interface AllocationAdjustment {
  actingCustodianId: number;
  toCustodianId: number;
  reason: string;
  receivingAgentCode?: string;
  lines: StockLine[];
}

interface TemporaryDeclaration {
  declaringCustodianId: number;
  holderCustodianId: number;
  issuedAt: string;
  source: string;
  lines: { templateId: number; quantity: number }[];
}

interface RetailAgent {
  code: string;
  name: string;
  managingCustodianId: number;
  contract: { contractNumber: string; startsOn: string; endsOn: string | null } | null;
}

interface PrintBatch {
  templateId: number;
  printerId: number;
  printedOn: string;
  quantity: number;
  quantityUnitId: number;
  unitCost: number;
  currency: string;
  serialFrom?: string;
  serialTo?: string;
}

export interface SavedVoucher {
  id: number;
  code: string;
}

export interface CurrentUser {
  isAuthenticated: boolean;
  isOnboarded: boolean;
  username: string;
  csrfToken: string | null;
  accessTokenExpiresAt: string | null;
  refreshTokenExpiresAt: string | null;
  permissions: Record<string, number[]>;
}

export class QlacApi {
  private readonly page: Page;
  private readonly ensureSession: () => Promise<void>;

  constructor(page: Page, ensureSession: () => Promise<void>) {
    this.page = page;
    this.ensureSession = ensureSession;
  }

  async createTemplate(fields: Record<string, unknown>): Promise<number> {
    return this.createdId(await this.create('/catalog/certificate-templates', fields));
  }

  async createTemplateStatus(fields: Record<string, unknown>): Promise<number> {
    await this.ensureSession();
    const res = await this.page.request.post(`${API_BASE}/catalog/certificate-templates`, {
      data: fields,
      headers: await this.csrfHeaders(),
    });
    return res.status();
  }

  async retireTemplate(templateId: number): Promise<number> {
    const res = await this.page.request.delete(`${API_BASE}/catalog/certificate-templates/${templateId}`, {
      headers: await this.csrfHeaders(),
    });
    return res.status();
  }

  async lowestTemplateId(): Promise<number> {
    const res = await this.page.request.get(`${API_BASE}/catalog/certificate-templates?sort=id&pageSize=1`);
    const body = (await res.json()) as { data: { items: { id: number }[] } };
    return body.data.items[0].id;
  }

  async templateListStatus(): Promise<number> {
    return this.status('/catalog/certificate-templates');
  }

  async recordPrintBatch(batch: PrintBatch): Promise<number> {
    return this.createdId(await this.create('/catalog/print-batches', batch));
  }

  async firstActivePrinterId(): Promise<number> {
    const res = await this.page.request.get(`${API_BASE}/catalog/printers/all`);
    expect(res.ok(), 'list printers').toBe(true);
    const body = (await res.json()) as { data: { id: number; status: string }[] };
    const printer = body.data.find((p) => p.status === 'ACTIVE');
    if (!printer) throw new Error('No active printer found in catalog.');
    return printer.id;
  }

  async receiveStock(receipt: StockReceipt): Promise<SavedVoucher> {
    const lines = [];
    for (const line of receipt.lines) {
      const printBatchId = line.printBatchId ?? (await this.printBatchFor(line, receipt.receivedOn));
      lines.push({ ...line, printBatchId });
    }
    return this.savedVoucher(await this.create('/custody/stock-receipts', { ...receipt, lines }));
  }

  async allocateStock(allocation: Allocation): Promise<SavedVoucher> {
    return this.savedVoucher(await this.create('/custody/allocations', allocation));
  }

  async savedVoucher(response: APIResponse | Response): Promise<SavedVoucher> {
    expect(response.status(), await response.text()).toBe(201);
    const location = response.headers()['location'];
    const res = await this.page.request.get(location);
    expect(res.ok(), `GET ${location}`).toBe(true);
    return ((await res.json()) as { data: SavedVoucher }).data;
  }

  async confirmAllocation(allocationId: number, confirmedByCustodianId: number): Promise<void> {
    await this.post(`/custody/allocations/${allocationId}/confirm`, { confirmedByCustodianId }, 204);
  }

  async adjustAllocation(allocationId: number, adjustment: AllocationAdjustment): Promise<void> {
    await this.post(`/custody/allocations/${allocationId}/adjust`, adjustment, 204);
  }

  async declareSold(declaration: TemporaryDeclaration): Promise<void> {
    await this.create('/custody/temporary-declarations', declaration);
  }

  async createRetailAgent(agent: RetailAgent): Promise<void> {
    await this.create('/custody/retail-agents', agent);
  }

  async custodianStockStatus(custodianId: number): Promise<number> {
    return this.status(`/custody/custodians/${custodianId}/stock`);
  }

  async currentUser(): Promise<CurrentUser> {
    const res = await this.page.request.get(`${API_BASE}/auth/me`);
    expect(res.ok(), 'current user').toBe(true);
    return ((await res.json()) as { data: CurrentUser }).data;
  }

  async userIdOf(username: string): Promise<string> {
    const res = await this.page.request.get(`${API_BASE}/admin/users`, { params: { search: username } });
    expect(res.ok(), 'list users').toBe(true);
    const body = (await res.json()) as { data: { items: { id: string; username: string }[] } };
    const user = body.data.items.find((u) => u.username === username);
    if (!user) throw new Error(`User ${username} not found in the admin list.`);
    return user.id;
  }

  async setUserRolesStatus(userId: string, roles: string[]): Promise<number> {
    const res = await this.page.request.put(`${API_BASE}/admin/users/${userId}/roles`, {
      data: { roles },
      headers: await this.csrfHeaders(),
    });
    return res.status();
  }

  async roleMatrixStatus(): Promise<number> {
    return this.status('/admin/roles');
  }

  private async printBatchFor(line: StockLine & { unitPrice: number }, printedOn: string): Promise<number> {
    return this.recordPrintBatch({
      templateId: line.templateId,
      printerId: await this.firstActivePrinterId(),
      printedOn,
      quantity: line.quantity,
      quantityUnitId: line.packagingUnitId,
      unitCost: line.unitPrice,
      currency: 'VND',
      serialFrom: line.serialFrom,
      serialTo: line.serialTo,
    });
  }

  private async status(path: string): Promise<number> {
    return (await this.page.request.get(`${API_BASE}${path}`)).status();
  }

  private async csrfHeaders(): Promise<Record<string, string> | undefined> {
    const res = await this.page.request.get(`${API_BASE}/auth/me`);
    if (!res.ok()) return undefined;
    const csrf = ((await res.json()) as { data?: Partial<CurrentUser> }).data?.csrfToken;
    return csrf ? { 'X-CSRF-TOKEN': csrf } : undefined;
  }

  private async post(path: string, data: unknown, status: number): Promise<APIResponse> {
    await this.ensureSession();
    const res = await this.page.request.post(`${API_BASE}${path}`, {
      data,
      headers: await this.csrfHeaders(),
    });
    expect(res.status(), `POST ${path}`).toBe(status);
    return res;
  }

  private create(path: string, data: unknown): Promise<APIResponse> {
    return this.post(path, data, 201);
  }

  private async createdId(res: APIResponse): Promise<number> {
    return idFromEnvelope(await res.json());
  }
}
