import { Suspense, lazy } from 'react';
import { KcPage } from './keycloak-theme/kc.gen';

const LazySpaApp = lazy(async () => {
  const [{ QueryClient, QueryClientProvider }, { default: App }] = await Promise.all([
    import('@tanstack/react-query'),
    import('./App.tsx'),
  ]);

  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        refetchOnWindowFocus: false,
      },
    },
  });

  function SpaBootstrap() {
    return (
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    );
  }

  return { default: SpaBootstrap };
});

export function RootEntry() {
  if (window.kcContext !== undefined) {
    return <KcPage kcContext={window.kcContext} />;
  }

  return (
    <Suspense>
      <LazySpaApp />
    </Suspense>
  );
}
