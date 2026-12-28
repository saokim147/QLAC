import { messageKey, translate } from '@/i18n/translate';
import type { PrintBatch, PrintBatchReceivingStatus } from '@/types/catalog';
import { formatNumber } from '@/utils/format';

export const RECEIVING_STATUS_LABELS = {
  NOT_RECEIVED: messageKey('Chưa nhập kho'),
  PARTIALLY_RECEIVED: messageKey('Nhập một phần'),
  FULLY_RECEIVED: messageKey('Đã nhập đủ'),
} satisfies Record<PrintBatchReceivingStatus, string>;

export function describeProgress(batch: PrintBatch, count: number): string {
  const total = batch.receiving?.total ?? 0;
  const progress = `${formatNumber(count)}/${formatNumber(total)}`;
  return batch.serialFrom ? translate('{progress} seri', { progress }) : progress;
}
