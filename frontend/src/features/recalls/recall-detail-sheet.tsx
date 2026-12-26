import { DetailField, DetailSection, DetailSheet } from '@/components/shared/detail-sheet';
import { StatusBadge } from '@/components/shared/status-badge';
import { useTranslate } from '@/i18n/translate';
import { getCustodianShortLabel } from '@/reference-data';
import type { PublicationTemplate } from '@/types/catalog';
import type { Recall } from '@/types/custody';
import { todayIsoDate } from '@/utils/date';
import { formatDateTime, formatNumber } from '@/utils/format';
import { getReturnedQuantity, isRecallOverdue, RECALL_STATUS_LABELS } from './recall-helpers';

interface RecallDetailSheetProps {
  recall: Recall;
  templateById: Map<number, PublicationTemplate>;
  unitName: (templateId: number) => string;
  onClose: () => void;
}

export function RecallDetailSheet({ recall, templateById, unitName, onClose }: RecallDetailSheetProps) {
  const tr = useTranslate();
  const templateCode = (id: number) => templateById.get(id)?.code ?? `#${id}`;

  return (
    <DetailSheet
      title={tr('Phiếu thu hồi {code}', { code: recall.code })}
      description={`${getCustodianShortLabel(recall.subordinateCustodianId)} → ${getCustodianShortLabel(recall.superiorCustodianId)}`}
      onClose={onClose}
    >
      <dl data-testid="recall-detail">
        <DetailField label={tr('Trạng thái')}>
          <span className="flex flex-wrap gap-1">
            <StatusBadge status={recall.status}>{tr(RECALL_STATUS_LABELS[recall.status])}</StatusBadge>
            {isRecallOverdue(recall, todayIsoDate()) ? (
              <StatusBadge status="OVERDUE">{tr('Quá hạn')}</StatusBadge>
            ) : null}
          </span>
        </DetailField>
        <DetailField label={tr('Ngày yêu cầu')}>{recall.requestedOn}</DetailField>
        <DetailField label={tr('Hạn trả')}>{recall.dueOn ?? '—'}</DetailField>
        <DetailField label={tr('Lý do thu hồi')}>{recall.reason}</DetailField>
        <DetailField label={tr('Người yêu cầu')}>{recall.requestedBy}</DetailField>
        {recall.closedBy ? (
          <DetailField label={tr('Người đóng phiếu')}>
            {recall.closedBy}, {formatDateTime(recall.closedAt)}
          </DetailField>
        ) : null}
        {recall.closeReason ? (
          <DetailField label={tr('Lý do đóng phiếu')}>{recall.closeReason}</DetailField>
        ) : null}
      </dl>

      <DetailSection title={tr('Ấn chỉ cần thu hồi')}>
        <ul className="divide-y rounded-lg border">
          {recall.lines.map((line) => {
            const returned = getReturnedQuantity(recall, line.templateId);
            const template = templateById.get(line.templateId);
            return (
              <li key={line.id} className="flex flex-col gap-0.5 px-3 py-2">
                <span>
                  <strong>{templateCode(line.templateId)}</strong>: {tr('yêu cầu')} {formatNumber(line.quantity)}{' '}
                  {unitName(line.templateId)}
                  {returned != null ? tr(', trả {returned}', { returned: formatNumber(returned) }) : ''}
                  {returned != null && returned < line.quantity
                    ? tr(', thiếu {missing}', { missing: formatNumber(line.quantity - returned) })
                    : ''}
                </span>
                {template ? <span className="text-muted-foreground">{template.name}</span> : null}
              </li>
            );
          })}
        </ul>
      </DetailSection>

      {recall.returns.map((attempt, index) => (
        <DetailSection key={attempt.id} title={`${tr('Lần trả')} ${index + 1}`}>
          <div data-testid="recall-return-attempt" className="border-l-2 pl-3">
            <p>
              {attempt.returnedOn}, {attempt.returnedBy}
              {attempt.scheduleRef ? tr(', bảng kê {scheduleRef}', { scheduleRef: attempt.scheduleRef }) : ''}
            </p>
            <ul>
              {attempt.lines.map((line) => (
                <li key={line.id}>
                  {templateCode(line.templateId)}: {formatNumber(line.quantity)}
                  {line.serialFrom ? <span className="font-mono"> ({line.serialFrom} → {line.serialTo})</span> : null}
                </li>
              ))}
            </ul>
            {attempt.shortfallReason ? <p>{tr('Lý do trả thiếu')}: {attempt.shortfallReason}</p> : null}
            {attempt.sentBackBy ? (
              <p className="text-destructive">
                {tr('{sentBackBy} trả lại phiếu: {sentBackReason}', {
                  sentBackBy: attempt.sentBackBy,
                  sentBackReason: attempt.sentBackReason ?? '—',
                })}
              </p>
            ) : null}
          </div>
        </DetailSection>
      ))}
    </DetailSheet>
  );
}
