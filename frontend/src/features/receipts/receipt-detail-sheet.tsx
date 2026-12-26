import { DetailField, DetailSection, DetailSheet } from '@/components/shared/detail-sheet';
import { Badge } from '@/components/ui/badge';
import { useTranslate } from '@/i18n/translate';
import { getCustodianShortLabel, getPackagingUnitName } from '@/reference-data';
import type { PublicationTemplate } from '@/types/catalog';
import type { StockReceipt, StockReceiptLine } from '@/types/custody';
import { formatCurrency, formatNumber } from '@/utils/format';

interface TemplateRollup {
  templateId: number;
  lines: StockReceiptLine[];
  totalQuantity: number;
  totalSerialCount: number | null;
  totalAmount: number;
}

function groupReceiptLinesByTemplate(lines: StockReceiptLine[]): TemplateRollup[] {
  const byTemplate = new Map<number, StockReceiptLine[]>();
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
    const totalAmount = groupLines.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0);
    return { templateId, lines: groupLines, totalQuantity, totalSerialCount, totalAmount };
  });
}

interface ReceiptDetailSheetProps {
  receipt: StockReceipt;
  templateById: Map<number, PublicationTemplate>;
  onClose: () => void;
}

export function ReceiptDetailSheet({ receipt, templateById, onClose }: ReceiptDetailSheetProps) {
  const tr = useTranslate();
  const totalAmount = receipt.lines.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0);

  return (
    <DetailSheet
      title={tr('Phiếu nhập kho {code}', { code: receipt.code })}
      description={getCustodianShortLabel(receipt.receivingCustodianId)}
      onClose={onClose}
    >
      <dl>
        <DetailField label={tr('Ngày nhận')}>{receipt.receivedOn}</DetailField>
        <DetailField label={tr('Đơn vị nhận')}>{getCustodianShortLabel(receipt.receivingCustodianId)}</DetailField>
        <DetailField label={tr('Người ghi nhận')}>{receipt.recordedBy}</DetailField>
        <DetailField label={tr('Chứng từ')}>{receipt.attachmentRef || '—'}</DetailField>
        <DetailField label={tr('Tổng thành tiền')}>
          <span className="font-medium">{formatCurrency(totalAmount)}</span>
        </DetailField>
      </dl>

      <DetailSection title={tr('Chi tiết dòng nhập')}>
        {groupReceiptLinesByTemplate(receipt.lines).map((group) => {
          const template = templateById.get(group.templateId);
          return (
            <div key={group.templateId} className="overflow-hidden rounded-lg border">
              <div data-testid="receipt-detail-group" className="flex flex-col gap-1.5 bg-muted/40 p-3">
                <div className="flex items-start justify-between gap-3">
                  <span className="font-semibold">{template?.code ?? `#${group.templateId}`}</span>
                  {template?.certificateDetail ? (
                    <Badge variant="outline">{template.certificateDetail.trackingMode}</Badge>
                  ) : null}
                </div>
                {template ? <span className="text-muted-foreground">{template.name}</span> : null}
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  <span>
                    {tr('SL ĐV')}: <strong>{formatNumber(group.totalQuantity)}</strong>
                  </span>
                  <span>
                    {tr('Số tờ')}: <strong>{formatNumber(group.totalSerialCount)}</strong>
                  </span>
                  <span>{tr('{count} dòng', { count: group.lines.length })}</span>
                  <strong className="ml-auto">{formatCurrency(group.totalAmount)}</strong>
                </div>
              </div>
              <ul className="divide-y">
                {group.lines.map((line) => (
                  <li
                    key={line.id}
                    data-testid="receipt-detail-line"
                    className="flex justify-between gap-3 px-3 py-2"
                  >
                    <div className="flex flex-col gap-0.5">
                      <span className={line.serialFrom ? 'font-mono' : undefined}>
                        {line.serialFrom && line.serialTo
                          ? `${line.serialFrom} → ${line.serialTo}`
                          : tr('Không quản lý seri')}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {formatNumber(line.quantity)} {getPackagingUnitName(line.packagingUnitId)}
                        {line.serialCount != null
                          ? ` · ${tr('{count} tờ', { count: formatNumber(line.serialCount) })}`
                          : ''}
                        {' · '}
                        {line.printBatchId != null
                          ? tr('Lô #{printBatchId}', { printBatchId: line.printBatchId })
                          : tr('Không gắn lô')}
                      </span>
                    </div>
                    <div className="flex shrink-0 flex-col gap-0.5 text-right">
                      <span className="font-medium">{formatCurrency(line.quantity * line.unitPrice)}</span>
                      <span className="text-xs text-muted-foreground">
                        {tr('Đơn giá')}: {formatCurrency(line.unitPrice)}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </DetailSection>
    </DetailSheet>
  );
}
