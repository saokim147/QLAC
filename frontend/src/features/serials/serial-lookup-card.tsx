import { useState, type FormEvent, type ReactNode } from 'react';
import { Search } from 'lucide-react';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { describeAgent } from '@/features/agent-transfers/agent-stock';
import { HOLDING_STATUS_LABELS, ISSUANCE_SOURCE_LABELS } from '@/features/declarations/declaration-helpers';
import { useSerialLookup } from '@/hooks/custody';
import { useTranslate } from '@/i18n/translate';
import { getCustodianShortLabel } from '@/reference-data';
import type { PublicationTemplate } from '@/types/catalog';
import type { SerialMatch } from '@/types/custody';
import { formatDateTime } from '@/utils/format';

interface SerialLookupCardProps {
  templates: PublicationTemplate[];
  renderAction?: (match: SerialMatch) => ReactNode;
}

export function SerialLookupCard({ templates, renderAction }: SerialLookupCardProps) {
  const tr = useTranslate();
  const [text, setText] = useState('');
  const [serial, setSerial] = useState('');
  const lookup = useSerialLookup(serial);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const next = text.trim();
    if (next === serial) void lookup.refetch();
    else setSerial(next);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{tr('Tra cứu ấn chỉ')}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <form onSubmit={handleSubmit} className="flex max-w-md gap-2">
          <Input
            aria-label={tr('Số seri')}
            placeholder={tr('Số seri')}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <Button type="submit" variant="outline" disabled={text.trim() === '' || lookup.isFetching}>
            {lookup.isFetching ? <Spinner data-icon="inline-start" /> : <Search data-icon="inline-start" />}
            {tr('Tra cứu')}
          </Button>
        </form>
        <ApiErrorBanner error={lookup.error} />
        {lookup.data?.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {tr('Không tìm thấy seri {serial} trong các kho bạn xem được.', { serial })}
          </p>
        ) : null}
        {lookup.data?.map((match) => {
          const template = templates.find((t) => t.id === match.holding.templateId);
          return (
            <div
              key={match.holding.id}
              data-testid="serial-match"
              className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border p-3 text-sm"
            >
              <span className="font-mono font-semibold">{match.serial}</span>
              <span>{template ? `${template.code} — ${template.name}` : `#${match.holding.templateId}`}</span>
              <span className="font-medium">{getCustodianShortLabel(match.holding.custodianId)}</span>
              {match.agent ? <span>{describeAgent(match.agent)}</span> : null}
              <StatusBadge status={match.holding.status}>
                {tr(HOLDING_STATUS_LABELS[match.holding.status])}
              </StatusBadge>
              {match.declaration ? (
                <span className="text-xs text-muted-foreground">
                  {tr('Phát hành {issuedAt}, nguồn: {source}', {
                    issuedAt: formatDateTime(match.declaration.issuedAt),
                    source: tr(ISSUANCE_SOURCE_LABELS[match.declaration.source]),
                  })}
                </span>
              ) : null}
              {match.lossReport ? (
                <span className="text-xs text-muted-foreground">
                  {tr('Phiếu {code}: {reason}', { code: match.lossReport.code, reason: match.lossReport.reason })}
                </span>
              ) : null}
              <span className="ml-auto">{renderAction?.(match)}</span>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
