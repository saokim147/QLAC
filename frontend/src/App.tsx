import { useEffect, useLayoutEffect } from 'react';
import {
  createHashHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  useNavigate,
  useRouterState,
} from '@tanstack/react-router';
import { AppShell, type AppRoute } from '@/components/layout/app-shell';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { AuthGate } from '@/features/auth/auth-gate';
import { RolesPage } from '@/features/admin/roles-page';
import { UsersPage } from '@/features/admin/users-page';
import { AgentTransfersPage } from '@/features/agent-transfers/agent-transfers-page';
import { AgentsPage } from '@/features/agents/agents-page';
import { AllocationsPage } from '@/features/allocations/allocations-page';
import { parseBatchListSearch } from '@/features/batches/batch-list-search';
import { PrintBatchesPage } from '@/features/batches/print-batches-page';
import { DeclarationsPage } from '@/features/declarations/declarations-page';
import { LossReportsPage } from '@/features/losses/loss-reports-page';
import { NewReceiptPage } from '@/features/receipts/new-receipt-page';
import { StockReceiptsPage } from '@/features/receipts/stock-receipts-page';
import { RequestsPage } from '@/features/requests/requests-page';
import { RecallsPage } from '@/features/recalls/recalls-page';
import { CustodianStockPage } from '@/features/stock/custodian-stock-page';
import { CertificateTemplatesPage } from '@/features/templates/certificate-templates-page';
import { NewTemplatePage } from '@/features/templates/new-template-page';
import { UsageReportPage } from '@/features/usage/usage-report-page';
import { parseUsageReportSearch } from '@/features/usage/usage-report-search';
import { useTranslate } from '@/i18n/translate';
import { useLanguageStore } from '@/stores/language-store';
import { useThemeStore } from '@/stores/theme-store';

const VALID_ROUTES: Record<AppRoute, true> = {
  stock: true,
  receipts: true,
  'allocation-requests': true,
  allocations: true,
  recalls: true,
  'loss-reports': true,
  'agent-transfers': true,
  'temporary-declarations': true,
  'usage-report': true,
  agents: true,
  templates: true,
  'print-batches': true,
  'admin-users': true,
  'admin-roles': true,
};

function parseRoute(pathname: string): AppRoute {
  const cleaned = pathname.split('/')[1] ?? '';
  return cleaned in VALID_ROUTES ? (cleaned as AppRoute) : 'stock';
}

function ShellLayout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  return (
    <AppShell route={parseRoute(pathname)} onNavigate={(next) => navigate({ to: `/${next}` })}>
      <Outlet />
    </AppShell>
  );
}

function StockPage() {
  const navigate = useNavigate();
  return <CustodianStockPage onNavigateToAllocations={() => navigate({ to: '/allocations' })} />;
}

const rootRoute = createRootRoute({
  component: ShellLayout,
  notFoundComponent: StockPage,
});

const stockRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/stock',
  component: StockPage,
});

const receiptsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/receipts',
  component: StockReceiptsPage,
});

const newReceiptRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/receipts/new',
  component: NewReceiptPage,
});

const allocationRequestsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/allocation-requests',
  component: RequestsPage,
});

const allocationsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/allocations',
  component: AllocationsPage,
});

const recallsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/recalls',
  component: RecallsPage,
});

const lossReportsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/loss-reports',
  component: LossReportsPage,
});

const agentTransfersRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/agent-transfers',
  component: AgentTransfersPage,
});

const temporaryDeclarationsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/temporary-declarations',
  component: DeclarationsPage,
});

const usageReportRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/usage-report',
  validateSearch: parseUsageReportSearch,
  component: UsageReportPage,
});

const agentsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/agents',
  component: AgentsPage,
});

const templatesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/templates',
  component: CertificateTemplatesPage,
});

const newTemplateRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/templates/new',
  component: NewTemplatePage,
});

const printBatchesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/print-batches',
  validateSearch: parseBatchListSearch,
  component: PrintBatchesPage,
});

const adminUsersRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/admin-users',
  component: UsersPage,
});

const adminRolesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/admin-roles',
  component: RolesPage,
});

const routeTree = rootRoute.addChildren([
  stockRoute,
  receiptsRoute,
  newReceiptRoute,
  allocationRequestsRoute,
  allocationsRoute,
  recallsRoute,
  lossReportsRoute,
  agentTransfersRoute,
  temporaryDeclarationsRoute,
  usageReportRoute,
  agentsRoute,
  templatesRoute,
  newTemplateRoute,
  printBatchesRoute,
  adminUsersRoute,
  adminRolesRoute,
]);

const router = createRouter({ routeTree, history: createHashHistory() });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

export default function App() {
  const tr = useTranslate();
  const language = useLanguageStore((s) => s.language);
  const theme = useThemeStore((s) => s.theme);

  useEffect(() => {
    document.documentElement.lang = language;
    document.title = tr('QLAC — Quản lý Ấn chỉ Bảo hiểm');
  }, [language, tr]);

  useLayoutEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  return (
    <TooltipProvider>
      <AuthGate>
        <RouterProvider router={router} />
      </AuthGate>
      <Toaster theme={theme} richColors position="bottom-right" />
    </TooltipProvider>
  );
}
