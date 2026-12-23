import type { SerialSchemaLike } from '@/utils/serial-range';
import { formatSerialSequence } from '@/utils/serial-range';
import type {
  CustodianStock,
  Recall,
  RecallDecision,
  RecallReturn,
  RecallStatus,
  SerialHolding,
} from '@/types/custody';

export const RECALL_STATUS_LABELS: Record<RecallStatus, string> = {
  REQUESTED: 'Chờ trả',
  RETURNED: 'Đã trả, chờ xác nhận',
  CONFIRMED: 'Hoàn tất',
  CANCELLED: 'Đã hủy',
  REJECTED: 'Từ chối',
};

export type RecallAction = 'return' | RecallDecision;

/** The steps a custodian may take on a recall now; the server enforces the same rules. */
export function getRecallActions(recall: Recall, custodianId: number): RecallAction[] {
  if (recall.status === 'REQUESTED') {
    if (recall.subordinateCustodianId === custodianId) return ['return', 'reject'];
    if (recall.superiorCustodianId === custodianId) return ['cancel'];
  }
  if (recall.status === 'RETURNED' && recall.superiorCustodianId === custodianId) {
    return ['confirm', 'send-back'];
  }
  return [];
}

export function isRecallOverdue(recall: Recall, today: string): boolean {
  return recall.status === 'REQUESTED' && recall.dueOn != null && recall.dueOn < today;
}

/** The latest return attempt, sent back or not. */
export function getLastReturn(recall: Recall): RecallReturn | undefined {
  return recall.returns[recall.returns.length - 1];
}

/** Quantity in the return that counts: the last one, unless it was sent back. */
export function getReturnedQuantity(recall: Recall, templateId: number): number | null {
  const last = getLastReturn(recall);
  if (!last || last.sentBackAt != null) return null;
  return last.lines.filter((l) => l.templateId === templateId).reduce((sum, l) => sum + l.quantity, 0);
}

/** Available stock per template id: serials for serialized templates, units otherwise. */
export function sumAvailableStock(stock: CustodianStock | undefined): Map<number, number> {
  const totals = new Map<number, number>();
  const add = (id: number, count: number) => {
    if (count > 0) totals.set(id, (totals.get(id) ?? 0) + count);
  };
  for (const h of stock?.serialHoldings ?? []) {
    if (h.status === 'AVAILABLE') add(h.templateId, h.seqTo - h.seqFrom + 1);
  }
  for (const b of stock?.quantityBalances ?? []) add(b.templateId, b.availableQuantity);
  return totals;
}

/** The start of an available holding, cut to what is still owed. */
export function suggestReturnRange(
  holding: Pick<SerialHolding, 'seqFrom' | 'seqTo'>,
  remaining: number,
  schema: SerialSchemaLike,
): { serialFrom: string; serialTo: string } {
  const seqTo = remaining > 0 ? Math.min(holding.seqTo, holding.seqFrom + remaining - 1) : holding.seqTo;
  return {
    serialFrom: formatSerialSequence(holding.seqFrom, schema),
    serialTo: formatSerialSequence(seqTo, schema),
  };
}
