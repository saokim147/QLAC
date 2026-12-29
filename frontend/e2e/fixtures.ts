import { expect, test as base, type Page, type TestInfo } from '@playwright/test';
import { AdminRolesPage } from './pages/admin-roles.page';
import { AdminUsersPage } from './pages/admin-users.page';
import { AgentTransfersPage } from './pages/agent-transfers.page';
import { AgentsPage } from './pages/agents.page';
import { AllocationsPage } from './pages/allocations.page';
import { AppShellPage } from './pages/app-shell.page';
import { CustodianStockPage } from './pages/custodian-stock.page';
import { DeclarationsPage } from './pages/declarations.page';
import { LossReportsPage } from './pages/loss-reports.page';
import { PrintBatchesPage } from './pages/print-batches.page';
import { RequestsPage } from './pages/requests.page';
import { RecallsPage } from './pages/recalls.page';
import { StockReceiptsPage } from './pages/stock-receipts.page';
import { TemplatesPage } from './pages/templates.page';
import { UsageReportPage } from './pages/usage-report.page';
import { QlacApi } from './support/api';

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
  lossReportsPage: LossReportsPage;
  agentsPage: AgentsPage;
  agentTransfersPage: AgentTransfersPage;
  usageReportPage: UsageReportPage;
  adminUsersPage: AdminUsersPage;
  adminRolesPage: AdminRolesPage;
  runTag: string;
  trackTemplate: (id: number) => void;
  api: QlacApi;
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
  lossReportsPage: async ({ page }, use) => {
    await use(new LossReportsPage(page));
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
    await use(crypto.randomUUID().slice(0, 8).toUpperCase());
  },
  trackTemplate: async ({ api, shell }, use) => {
    const ids: number[] = [];
    await use((id: number) => {
      if (!ids.includes(id)) ids.push(id);
    });
    await shell.actAsSystem();
    for (const id of ids) {
      const status = await api.retireTemplate(id);
      if (status !== 204) {
        console.warn(
          `[cleanup] Retiring template #${id} failed with HTTP ${status}; its serial schema stays taken.`,
        );
      }
    }
  },
  api: async ({ page, shell }, use) => {
    await use(new QlacApi(page, () => shell.ensureSession()));
  },
});

export { expect } from '@playwright/test';
