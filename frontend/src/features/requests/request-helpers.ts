import type { AllocationRequest, AllocationRequestStatus } from '@/types/custody';

export const REQUEST_STATUS_LABELS: Record<AllocationRequestStatus, string> = {
  REQUESTED: 'Chờ duyệt',
  ALLOCATED: 'Đã cấp phát',
  REJECTED: 'Từ chối',
  WITHDRAWN: 'Đã rút',
};

export type RequestAction = 'allocate' | 'reject' | 'withdraw';

/** The steps a custodian may take on a request now; the server enforces the same rules. */
export function getRequestActions(request: AllocationRequest, custodianId: number): RequestAction[] {
  if (request.status !== 'REQUESTED') return [];
  if (request.superiorCustodianId === custodianId) return ['allocate', 'reject'];
  if (request.requestingCustodianId === custodianId) return ['withdraw'];
  return [];
}

/** Serials or units given for a template; null until the superior has allocated. */
export function getAllocatedQuantity(request: AllocationRequest, templateId: number): number | null {
  if (!request.allocation) return null;
  return request.allocation.lines
    .filter((l) => l.templateId === templateId)
    .reduce((sum, l) => sum + (l.serialCount ?? l.quantity), 0);
}
