import type { PlainMessageKey } from '@/i18n/translate';
import type { LossReport, LossReportKind, LossReportStatus } from '@/types/custody';

export const LOSS_KIND_LABELS: Record<LossReportKind, PlainMessageKey> = {
  LOST: 'Mất',
  DAMAGED: 'Hỏng',
};

export const LOSS_STATUS_LABELS: Record<LossReportStatus, PlainMessageKey> = {
  PENDING: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Từ chối|status',
};

export function awaitsDecisionBy(report: LossReport, custodianId: number, isAdmin: boolean): boolean {
  return (
    report.status === 'PENDING' &&
    report.approverCustodianId === custodianId &&
    (report.custodianId !== custodianId || isAdmin)
  );
}
