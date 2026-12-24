import type { AllocationRequest, AllocationRequestStatus } from '@/types/custody';
import type { PlainMessageKey } from '@/i18n/translate';

export const REQUEST_STATUS_LABELS: Record<AllocationRequestStatus, PlainMessageKey> = {
  REQUESTED: 'Chờ duyệt',
  ALLOCATED: 'Đã cấp phát',
  REJECTED: 'Từ chối|status',
  WITHDRAWN: 'Đã rút',
};

export type RequestAction = 'allocate' | 'reject' | 'withdraw';

export function getRequestActions(request: AllocationRequest, custodianId: number): RequestAction[] {
  if (request.status !== 'REQUESTED') return [];
  if (request.superiorCustodianId === custodianId) return ['allocate', 'reject'];
  if (request.requestingCustodianId === custodianId) return ['withdraw'];
  return [];
}

export function getAllocatedQuantity(request: AllocationRequest, templateId: number): number | null {
  if (!request.allocation) return null;
  return request.allocation.lines
    .filter((l) => l.templateId === templateId)
    .reduce((sum, l) => sum + (l.serialCount ?? l.quantity), 0);
}
