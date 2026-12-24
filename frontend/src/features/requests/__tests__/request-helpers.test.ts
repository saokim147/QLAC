import { describe, expect, it } from 'vitest';
import { getAllocatedQuantity, getRequestActions } from '@/features/requests/request-helpers';
import type { Allocation, AllocationLine, AllocationRequest, AllocationRequestStatus } from '@/types/custody';

function request(status: AllocationRequestStatus, allocation: Allocation | null = null): AllocationRequest {
  return {
    id: 1,
    code: 'DN1',
    requestingCustodianId: 101,
    superiorCustodianId: 2,
    receivingAgentCode: null,
    requestedOn: '2026-12-01',
    note: null,
    status,
    requestedBy: 'pkd1',
    requestedAt: '2026-12-01T00:00:00Z',
    closedBy: null,
    closedAt: null,
    closeReason: null,
    lines: [{ id: 1, templateId: 6, quantity: 40 }],
    allocation,
  };
}

const line = (templateId: number, quantity: number, serialCount: number | null): AllocationLine => ({
  id: 1,
  allocationId: 1,
  templateId,
  quantity,
  packagingUnitId: 1,
  serialCount,
  seqFrom: null,
  seqTo: null,
  serialFrom: null,
  serialTo: null,
});

describe('allocation request helpers', () => {
  it('offers each side only the steps an open request allows', () => {
    expect(getRequestActions(request('REQUESTED'), 2)).toEqual(['allocate', 'reject']);
    expect(getRequestActions(request('REQUESTED'), 101)).toEqual(['withdraw']);
    expect(getRequestActions(request('REQUESTED'), 1)).toEqual([]);
    for (const closed of ['ALLOCATED', 'REJECTED', 'WITHDRAWN'] as const) {
      expect([2, 101].flatMap((id) => getRequestActions(request(closed), id)), closed).toEqual([]);
    }
  });

  it('counts serials, not books, in what was allocated', () => {
    const allocation: Allocation = {
      id: 1,
      code: 'CP1',
      fromCustodianId: 2,
      toCustodianId: 101,
      allocationRequestId: 1,
      receivingAgentCode: null,
      allocatedOn: '2026-12-02',
      status: 'PENDING_CONFIRMATION',
      recordedBy: 'qldl',
      confirmedBy: null,
      confirmedAt: null,
      lines: [line(6, 2, 20), line(6, 5, 5), line(7, 30, null)],
      adjustments: [],
    };

    expect(getAllocatedQuantity(request('REQUESTED'), 6)).toBeNull();
    expect(getAllocatedQuantity(request('ALLOCATED', allocation), 6)).toBe(25);
    expect(getAllocatedQuantity(request('ALLOCATED', allocation), 7)).toBe(30);
    expect(getAllocatedQuantity(request('ALLOCATED', allocation), 8)).toBe(0);
  });
});
