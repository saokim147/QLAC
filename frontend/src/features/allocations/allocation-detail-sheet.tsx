import { DetailField, DetailSection, DetailSheet } from '@/components/shared/detail-sheet';
import { StatusBadge } from '@/components/shared/status-badge';
import { useTranslate } from '@/i18n/translate';
import { getCustodianShortLabel, getPackagingUnitName } from '@/reference-data';
import type { PublicationTemplate } from '@/types/catalog';
import type { Allocation, AllocationLine } from '@/types/custody';
import { formatDateTime, formatNumber } from '@/utils/format';

interface AllocationTemplateRollup {
  templateId: number;
  lines: AllocationLine[];
  totalQuantity: number;
  totalSerialCount: number | null;
}

function groupAllocationLines(lines: AllocationLine[]): AllocationTemplateRollup[] {
  const byTemplate = new Map<number, AllocationLine[]>();
  for (const line of lines) {
    const bucket = byTemplate.get(line.templateId);
    if (bucket) bucket.push(line);
    else byTemplate.set(line.templateId, [line]);
  }
  return Array.from(byTemplate.entries()).map(([templateId, groupLines]) => {
    const totalQuantity = groupLines.reduce((sum, l) => sum + l.quantity, 0);
    const hasSerials = groupLines.some((l) => l.serialCount != null);
    const totalSerialCount = hasSerials
      ? groupLines.reduce((sum, l) => sum + (l.serialCount ?? 0), 0)
      : null;
    return { templateId, lines: groupLines, totalQuantity, totalSerialCount };
  });
}

interface AllocationDetailSheetProps {
  allocation: Allocation;
  templateById: Map<number, PublicationTemplate>;
  onClose: () => void;
}

export function AllocationDetailSheet({ allocation, templateById, onClose }: AllocationDetailSheetProps) {
  const tr = useTranslate();

  return (
    <DetailSheet
      title={tr('Phiếu cấp phát {code}', { code: allocation.code })}
      description={`${getCustodianShortLabel(allocation.fromCustodianId)} → ${getCustodianShortLabel(allocation.toCustodianId)}`}
      onClose={onClose}
    >
      <dl>
        <DetailField label={tr('Trạng thái')}>
          <StatusBadge status={allocation.status} />
        </DetailField>
        <DetailField label={tr('Ngày cấp')}>{allocation.allocatedOn}</DetailField>
        <DetailField label={tr('Đơn vị cấp')}>{getCustodianShortLabel(allocation.fromCustodianId)}</DetailField>
        <DetailField label={tr('Cấp cho')}>{getCustodianShortLabel(allocation.toCustodianId)}</DetailField>
        <DetailField label={tr('Mã đại lý')}>{allocation.receivingAgentCode || '—'}</DetailField>
        <DetailField label={tr('Người lập')}>
          {allocation.recordedBy}
          {allocation.allocationRequestId !== null ? (
            <span className="text-muted-foreground"> · {tr('Theo đề nghị của cấp dưới')}</span>
          ) : null}
        </DetailField>
        <DetailField label={tr('Người xác nhận')}>{allocation.confirmedBy ?? '—'}</DetailField>
        <DetailField label={tr('Thời điểm xác nhận')}>{formatDateTime(allocation.confirmedAt)}</DetailField>
      </dl>

      <DetailSection title={tr('Chi tiết dòng cấp phát')}>
        {groupAllocationLines(allocation.lines).map((group) => {
          const template = templateById.get(group.templateId);
          return (
            <div key={group.templateId} className="overflow-hidden rounded-lg border">
              <div data-testid="allocation-detail-group" className="flex flex-col gap-1.5 bg-muted/40 p-3">
                <span className="font-semibold">{template?.code ?? `#${group.templateId}`}</span>
                {template ? <span className="text-muted-foreground">{template.name}</span> : null}
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  <span>
                    {tr('Tổng SL')}: <strong>{formatNumber(group.totalQuantity)}</strong>
                  </span>
                  <span>
                    {tr('Tổng seri')}: <strong>{formatNumber(group.totalSerialCount)}</strong>
                  </span>
                  <span>{tr('{count} dòng', { count: group.lines.length })}</span>
                </div>
              </div>
              <ul className="divide-y">
                {group.lines.map((line) => (
                  <li
                    key={line.id}
                    data-testid="allocation-detail-line"
                    className="flex justify-between gap-3 px-3 py-2"
                  >
                    <span className={line.serialFrom ? 'font-mono' : undefined}>
                      {line.serialFrom && line.serialTo
                        ? `${line.serialFrom} → ${line.serialTo}`
                        : tr('Không quản lý seri')}
                    </span>
                    <span className="shrink-0 text-right">
                      {formatNumber(line.quantity)} {getPackagingUnitName(line.packagingUnitId)}
                      {line.serialCount != null
                        ? ` · ${tr('{count} tờ', { count: formatNumber(line.serialCount) })}`
                        : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </DetailSection>

      {allocation.adjustments.length > 0 ? (
        <DetailSection title={tr('Đã điều chỉnh {count} lần', { count: allocation.adjustments.length })}>
          {allocation.adjustments.map((adjustment, index) => (
            <div key={adjustment.id} data-testid="allocation-adjustment" className="border-l-2 pl-3">
              <p>
                {tr('Điều chỉnh lần')} {index + 1} — {formatDateTime(adjustment.adjustedAt)},{' '}
                {adjustment.adjustedBy}: {adjustment.reason}
              </p>
              <p className="text-muted-foreground">
                {tr('Trước đó: cấp cho')} {getCustodianShortLabel(adjustment.previousToCustodianId)}
                {adjustment.previousReceivingAgentCode
                  ? tr(', đại lý {previousReceivingAgentCode}', {
                    previousReceivingAgentCode: adjustment.previousReceivingAgentCode,
                  })
                  : ''}
              </p>
              <ul className="text-muted-foreground">
                {adjustment.previousLines.map((line) => (
                  <li key={line.id}>
                    {templateById.get(line.templateId)?.code ?? `#${line.templateId}`}:{' '}
                    {formatNumber(line.quantity)} {getPackagingUnitName(line.packagingUnitId)}
                    {line.serialFrom ? <span className="font-mono"> ({line.serialFrom} → {line.serialTo})</span> : null}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </DetailSection>
      ) : null}
    </DetailSheet>
  );
}
