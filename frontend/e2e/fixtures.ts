import { expect, test as base, type APIResponse, type Page, type TestInfo } from '@playwright/test';
import { AdminUsersPage } from './pages/admin-users.page';
import { AllocationsPage } from './pages/allocations.page';
import { API_BASE, idFromEnvelope } from './pages/base.page';
import { AppShellPage } from './pages/app-shell.page';
import { CustodianStockPage } from './pages/custodian-stock.page';
import { PrintBatchesPage } from './pages/print-batches.page';
import { RequestsPage } from './pages/requests.page';
import { RecallsPage } from './pages/recalls.page';
import { StockReceiptsPage } from './pages/stock-receipts.page';
import { TemplatesPage } from './pages/templates.page';

interface AppFixtures {
  shell: AppShellPage;
  templatesPage: TemplatesPage;
  batchesPage: PrintBatchesPage;
  receiptsPage: StockReceiptsPage;
  stockPage: CustodianStockPage;
  allocationsPage: AllocationsPage;
  requestsPage: RequestsPage;
  recallsPage: RecallsPage;
  adminUsersPage: AdminUsersPage;
  /** Short unique suffix so codes never collide across runs on a shared database. */
  runTag: string;
  /**
   * Registers a created template ID for automatic retirement on teardown so exclusive
   * serial_schema_id constraints never leak across test runs, even after mid-test failures.
   */
  trackTemplate: (id: number) => void;
  /** Helpers for arranging data directly through the live backend using the active session cookie + CSRF. */
  api: {
    /** POSTs a JSON body with CSRF header, asserts `status` and returns the response. */
    post: (path: string, data: unknown, status: number) => Promise<APIResponse>;
    /** Creates a certificate template through the API and returns its ID. */
    createTemplate: (fields: Record<string, unknown>) => Promise<number>;
  };
}

async function fetchCsrfToken(page: Page): Promise<string | null> {
  const meRes = await page.request.get(`${API_BASE}/auth/me`);
  if (!meRes.ok()) return null;
  const envelope = (await meRes.json()) as { data?: { csrfToken?: string | null } };
  return envelope.data?.csrfToken ?? null;
}

/** Fails a passing test when the browser reported uncaught exceptions. */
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
  adminUsersPage: async ({ page }, use) => {
    await use(new AdminUsersPage(page));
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
    // Retiring templates needs a catalog editor; the test may have ended
    // signed out or as a custody-only user, which would leave exclusive serial schemas taken.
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
    // Specs may arrange data before touching any screen; bootstrap a session first.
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
