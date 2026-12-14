import { useCallback, useEffect, useState } from 'react';
import { AppShell, type AppRoute } from '@/components/layout/app-shell';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { WorkspaceProvider } from '@/context/workspace-context';
import { AllocationsPage } from '@/features/allocations/allocations-page';
import { PrintBatchesPage } from '@/features/batches/print-batches-page';
import { StockReceiptsPage } from '@/features/receipts/stock-receipts-page';
import { CustodianStockPage } from '@/features/stock/custodian-stock-page';
import { CertificateTemplatesPage } from '@/features/templates/certificate-templates-page';

const VALID_ROUTES: Record<AppRoute, true> = {
  stock: true,
  receipts: true,
  allocations: true,
  templates: true,
  'print-batches': true,
};

function parseHashRoute(hash: string): AppRoute {
  const cleaned = hash.replace(/^#\/?/, '').split('?')[0];
  return cleaned in VALID_ROUTES ? (cleaned as AppRoute) : 'stock';
}

function AppContent() {
  const [route, setRoute] = useState<AppRoute>(() => parseHashRoute(window.location.hash));

  useEffect(() => {
    const onHashChange = () => {
      setRoute(parseHashRoute(window.location.hash));
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((next: AppRoute) => {
    const targetHash = `#/${next}`;
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
    setRoute(next);
  }, []);

  return (
    <AppShell route={route} onNavigate={navigate}>
      {route === 'stock' ? (
        <CustodianStockPage onNavigateToAllocations={() => navigate('allocations')} />
      ) : route === 'receipts' ? (
        <StockReceiptsPage />
      ) : route === 'allocations' ? (
        <AllocationsPage />
      ) : route === 'templates' ? (
        <CertificateTemplatesPage />
      ) : (
        <PrintBatchesPage />
      )}
    </AppShell>
  );
}

export default function App() {
  return (
    <TooltipProvider>
      <WorkspaceProvider>
        <AppContent />
        <Toaster theme="light" richColors position="bottom-right" />
      </WorkspaceProvider>
    </TooltipProvider>
  );
}
