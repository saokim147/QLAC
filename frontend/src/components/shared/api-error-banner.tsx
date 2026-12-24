import { AlertCircle } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ApiClientError } from '@/api/client';
import { useTranslate } from '@/i18n/translate';

interface ApiErrorBannerProps {
  error: unknown;
  title?: string;
}

export function ApiErrorBanner({ error, title }: ApiErrorBannerProps) {
  const tr = useTranslate();
  if (!error) return null;

  const isClientError = error instanceof ApiClientError;
  const heading =
    title ??
    (isClientError && error.statusCode === 409
      ? tr('Xung đột dữ liệu nghiệp vụ (409)')
      : isClientError && error.statusCode === 400
        ? tr('Dữ liệu chưa hợp lệ (400)')
        : tr('Không thể xử lý yêu cầu'));

  const message =
    error instanceof Error ? error.message : tr('Đã xảy ra lỗi không xác định.');
  const detailErrors = isClientError ? error.errors : [];

  return (
    <Alert variant="destructive" data-testid="api-error-banner">
      <AlertCircle />
      <AlertTitle>{heading}</AlertTitle>
      <AlertDescription>
        <p>{message}</p>
        {detailErrors.length > 0 && (
          <ul className="mt-1.5 list-disc pl-4 text-xs">
            {detailErrors.map((item, idx) => (
              <li key={`${item.field}-${idx}`}>
                {item.field ? <span className="font-medium">{item.field}: </span> : null}
                {item.message}
              </li>
            ))}
          </ul>
        )}
      </AlertDescription>
    </Alert>
  );
}
