import { expect, test as base, type APIResponse, type Page, type TestInfo } from '@playwright/test';
import { AdminRolesPage } from './pages/admin-roles.page';
import { AdminUsersPage } from './pages/admin-users.page';
import { AgentTransfersPage } from './pages/agent-transfers.page';
import { AgentsPage } from './pages/agents.page';
import { AllocationsPage } from './pages/allocations.page';
import { API_BASE, idFromEnvelope } from './pages/base.page';
import { AppShellPage } from './pages/app-shell.page';
import { CustodianStockPage } from './pages/custodian-stock.page';
import { DeclarationsPage } from './pages/declarations.page';
import { PrintBatchesPage } from './pages/print-batches.page';
import { RequestsPage } from './pages/requests.page';
import { RecallsPage } from './pages/recalls.page';
import { StockReceiptsPage } from './pages/stock-receipts.page';
import { TemplatesPage } from './pages/templates.page';
import { UsageReportPage } from './pages/usage-report.page';

interface AppFixtures {
  shell: AppShellPage;
  templatesPage: TemplatesPage;
  batchesPage: PrintBatchesPage;
  receiptsPage: StockReceiptsPage;
  stockPage: CustodianStockPage;
  allocationsPage: AllocationsPage;
  requestsPage: RequestsPage;
  recallsPage: RecallsPage;
  declarationsPage: DeclarationsPage;
  agentsPage: AgentsPage;
  agentTransfersPage: AgentTransfersPage;
  usageReportPage: UsageReportPage;
  adminUsersPage: AdminUsersPage;
  adminRolesPage: AdminRolesPage;
  runTag: string;
  trackTemplate: (id: number) => void;
  api: {
    post: (path: string, data: unknown, status: number) => Promise<APIResponse>;
    createTemplate: (fields: Record<string, unknown>) => Promise<number>;
  };
}

async function fetchCsrfToken(page: Page): Promise<string | null> {
  const meRes = await page.request.get(`${API_BASE}/auth/me`);
  if (!meRes.ok()) return null;
  const envelope = (await meRes.json()) as { data?: { csrfToken?: string | null } };
  return envelope.data?.csrfToken ?? null;
}

async function pageErrors(
  { page }: { page: Page },
  use: () => Promise<void>,
  testInfo: TestInfo,
): Promise<void> {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await use();
  expect(
    testInfo.status === 'passed' ? errors : [],
    'Uncaught browser exceptions',
  ).toEqual([]);
}

export const test = base.extend<AppFixtures & { pageErrors: void }>({
  pageErrors: [pageErrors, { auto: true }],
  shell: async ({ page }, use) => {
    await use(new AppShellPage(page));
  },
  templatesPage: async ({ page }, use) => {
    await use(new TemplatesPage(page));
  },
  batchesPage: async ({ page }, use) => {
    await use(new PrintBatchesPage(page));
  },
  receiptsPage: async ({ page }, use) => {
    await use(new StockReceiptsPage(page));
  },
  stockPage: async ({ page }, use) => {
    await use(new CustodianStockPage(page));
  },
  allocationsPage: async ({ page }, use) => {
    await use(new AllocationsPage(page));
  },
  requestsPage: async ({ page }, use) => {
    await use(new RequestsPage(page));
  },
  recallsPage: async ({ page }, use) => {
    await use(new RecallsPage(page));
  },
  declarationsPage: async ({ page }, use) => {
    await use(new DeclarationsPage(page));
  },
  agentTransfersPage: async ({ page }, use) => {
    await use(new AgentTransfersPage(page));
  },
  agentsPage: async ({ page }, use) => {
    await use(new AgentsPage(page));
  },
  usageReportPage: async ({ page }, use) => {
    await use(new UsageReportPage(page));
  },
  adminUsersPage: async ({ page }, use) => {
    await use(new AdminUsersPage(page));
  },
  adminRolesPage: async ({ page }, use) => {
    await use(new AdminRolesPage(page));
  },
  // eslint-disable-next-line no-empty-pattern
  runTag: async ({}, use) => {
    const tag = `${Date.now().toString(36).slice(-5)}${Math.floor(Math.random() * 100)}`;
    await use(tag.toUpperCase());
  },
  trackTemplate: async ({ page, shell }, use) => {
    const ids: number[] = [];
    await use((id: number) => {
      if (!ids.includes(id)) ids.push(id);
    });
    await shell.actAsSystem();
    const csrf = await fetchCsrfToken(page);
    for (const id of ids) {
      const res = await page.request.delete(`${API_BASE}/catalog/certificate-templates/${id}`, {
        headers: csrf ? { 'X-CSRF-TOKEN': csrf } : undefined,
      });
      if (res.status() !== 204) {
        console.warn(
          `[cleanup] Retiring template #${id} failed with HTTP ${res.status()}; its serial schema stays taken.`,
        );
      }
    }
  },
  api: async ({ page, shell }, use) => {
    await shell.ensureSession();
    const post = async (path: string, data: unknown, status: number) => {
      const csrf = await fetchCsrfToken(page);
      const res = await page.request.post(path, {
        data,
        headers: csrf ? { 'X-CSRF-TOKEN': csrf } : undefined,
      });
      expect(res.status(), `POST ${path}`).toBe(status);
      return res;
    };
    await use({
      post,
      createTemplate: async (fields) => {
        const res = await post(`${API_BASE}/catalog/certificate-templates`, fields, 201);
        return idFromEnvelope(await res.json());
      },
    });
  },
});

export { expect } from '@playwright/test';
