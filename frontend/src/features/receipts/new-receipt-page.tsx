import { Navigate, useNavigate } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useCan } from '@/hooks/auth';
import { useAllCertificateTemplates, useAllPrintBatches } from '@/hooks/catalog';
import { useTranslate } from '@/i18n/translate';
import { ReceiptForm } from './receipt-form';

export function NewReceiptPage() {
  const tr = useTranslate();
  const navigate = useNavigate();
  const mayReceive = useCan('stock.receive');
  const templatesQuery = useAllCertificateTemplates();
  const batchesQuery = useAllPrintBatches();
  const loading = !templatesQuery.isFetchedAfterMount || !batchesQuery.isFetchedAfterMount;
  const backToList = () => void navigate({ to: '/receipts' });

  if (!mayReceive) return <Navigate to="/receipts" />;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <div className="flex items-center gap-2">
        <Button type="button" variant="ghost" size="icon-sm" aria-label={tr('Quay lại')} onClick={backToList}>
          <ArrowLeft />
        </Button>
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{tr('Nhập kho mới')}</h1>
          <p className="text-sm text-muted-foreground">{tr('Phiếu đã lưu không sửa được.')}</p>
        </div>
      </div>
      <ApiErrorBanner error={templatesQuery.error ?? batchesQuery.error} />
      <Card>
        <CardContent>
          {loading ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <ReceiptForm
              templates={templatesQuery.data ?? []}
              batches={batchesQuery.data ?? []}
              onClose={backToList}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
