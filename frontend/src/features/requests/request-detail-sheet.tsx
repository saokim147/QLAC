import { Link } from '@tanstack/react-router';
import { DetailField, DetailSection, DetailSheet } from '@/components/shared/detail-sheet';
import { StatusBadge } from '@/components/shared/status-badge';
import { AgentCodeHint } from '@/features/agents/agent-code-hint';
import { useTranslate } from '@/i18n/translate';
import { getCustodianShortLabel } from '@/reference-data';
import type { PublicationTemplate } from '@/types/catalog';
import type { AllocationRequest } from '@/types/custody';
import { formatDateTime, formatNumber } from '@/utils/format';
import { getAllocatedQuantity, REQUEST_STATUS_LABELS } from './request-helpers';

interface RequestDetailSheetProps {
  request: AllocationRequest;
  templateById: Map<number, PublicationTemplate>;
  unitName: (templateId: number) => string;
  onClose: () => void;
}

export function RequestDetailSheet({ request, templateById, unitName, onClose }: RequestDetailSheetProps) {
  const tr = useTranslate();

  return (
    <DetailSheet
      title={tr('Đề nghị cấp {code}', { code: request.code })}
      description={`${getCustodianShortLabel(request.requestingCustodianId)} → ${getCustodianShortLabel(request.superiorCustodianId)}`}
      onClose={onClose}
    >
      <dl data-testid="request-detail">
        <DetailField label={tr('Trạng thái')}>
          <StatusBadge status={request.status}>{tr(REQUEST_STATUS_LABELS[request.status])}</StatusBadge>
        </DetailField>
        <DetailField label={tr('Ngày đề nghị')}>{request.requestedOn}</DetailField>
        <DetailField label={tr('Người đề nghị')}>{request.requestedBy}</DetailField>
        {request.closedBy ? (
          <DetailField label={tr('Người xử lý')}>
            {request.closedBy}, {formatDateTime(request.closedAt)}
          </DetailField>
        ) : null}
        {request.closeReason ? <DetailField label={tr('Lý do')}>{request.closeReason}</DetailField> : null}
        {request.allocation ? (
          <DetailField label={tr('Phiếu cấp phát')}>
            <span className="font-mono font-medium">{request.allocation.code}</span>
          </DetailField>
        ) : null}
        <DetailField label={tr('Mã đại lý nhận')}>
          {request.receivingAgentCode ?? '—'}
          {request.receivingAgentCode ? <AgentCodeHint code={request.receivingAgentCode} /> : null}
        </DetailField>
        <DetailField label={tr('Ghi chú')}>{request.note || '—'}</DetailField>
      </dl>

      <DetailSection title={tr('Ấn chỉ đề nghị')}>
        <ul className="divide-y rounded-lg border">
          {request.lines.map((line) => {
            const template = templateById.get(line.templateId);
            const allocated = getAllocatedQuantity(request, line.templateId);
            return (
              <li key={line.id} data-testid="request-detail-line" className="flex flex-col gap-0.5 px-3 py-2">
                <span>
                  <strong>{template?.code ?? `#${line.templateId}`}</strong>: {tr('đề nghị')}{' '}
                  {formatNumber(line.quantity)} {unitName(line.templateId)}
                  {allocated !== null ? tr(', cấp {allocated}', { allocated: formatNumber(allocated) }) : ''}
                </span>
                {template ? <span className="text-muted-foreground">{template.name}</span> : null}
              </li>
            );
          })}
        </ul>
      </DetailSection>

      <Link
        to="/usage-report"
        search={{ custodianId: request.requestingCustodianId }}
        className="w-fit font-medium text-primary underline underline-offset-4"
      >
        {tr('Xem tình hình sử dụng của {custodian}', {
          custodian: getCustodianShortLabel(request.requestingCustodianId),
        })}
      </Link>
    </DetailSheet>
  );
}
