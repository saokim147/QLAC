import { Navigate, useNavigate } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useHasPermission } from '@/hooks/auth';
import { useAllCertificateTemplates } from '@/hooks/catalog';
import { useTranslate } from '@/i18n/translate';
import { TemplateForm } from './template-form';

export function NewTemplatePage() {
  const tr = useTranslate();
  const navigate = useNavigate();
  const canEditCatalog = useHasPermission('catalog.write');
  const allTemplatesQuery = useAllCertificateTemplates();
  const backToList = () => void navigate({ to: '/templates' });

  if (!canEditCatalog) return <Navigate to="/templates" />;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <div className="flex items-center gap-2">
        <Button type="button" variant="ghost" size="icon-sm" aria-label={tr('Quay lại')} onClick={backToList}>
          <ArrowLeft />
        </Button>
        <h1 className="text-xl font-semibold tracking-tight">{tr('Thêm mẫu ấn chỉ')}</h1>
      </div>
      <ApiErrorBanner error={allTemplatesQuery.error} />
      <Card>
        <CardContent>
          <TemplateForm
            editingTemplate={null}
            allTemplates={allTemplatesQuery.data ?? []}
            templatesLoading={allTemplatesQuery.isPending}
            hasPrintBatches={false}
            hasReceivedStock={false}
            onClose={backToList}
            footerClassName="sm:flex-row sm:justify-end"
          />
        </CardContent>
      </Card>
    </div>
  );
}
