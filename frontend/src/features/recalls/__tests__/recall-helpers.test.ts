import { describe, expect, it } from 'vitest';
import {
  getRecallActions,
  getReturnedQuantity,
  isRecallOverdue,
  suggestReturnRange,
  sumAvailableStock,
} from '@/features/recalls/recall-helpers';
import { getSubordinates } from '@/reference-data';
import type { Recall, RecallReturn, RecallStatus } from '@/types/custody';

function recall(status: RecallStatus, overrides: Partial<Recall> = {}): Recall {
  return {
    id: 1,
    code: 'TH1',
    superiorCustodianId: 1,
    subordinateCustodianId: 2,
    requestedOn: '2026-12-01',
    dueOn: '2026-12-10',
    reason: 'Dư tồn',
    status,
    requestedBy: 'kt.tsc',
    requestedAt: '2026-12-01T00:00:00Z',
    closedBy: null,
    closedAt: null,
    closeReason: null,
    lines: [{ id: 1, templateId: 6, quantity: 20 }],
    returns: [],
    ...overrides,
  };
}

const attempt = (quantities: number[], sentBackAt: string | null = null): RecallReturn => ({
  id: 1,
  returnedOn: '2026-12-05',
  scheduleRef: null,
  shortfallReason: null,
  returnedBy: 'qldl.angiang',
  returnedAt: '2026-12-05T00:00:00Z',
  sentBackBy: null,
  sentBackAt,
  sentBackReason: null,
  lines: quantities.map((quantity, id) => ({ id, templateId: 6, quantity, serialFrom: null, serialTo: null })),
});

describe('recall helpers', () => {
  it('offers each side only the steps its status allows', () => {
    expect(getRecallActions(recall('REQUESTED'), 1)).toEqual(['cancel']);
    expect(getRecallActions(recall('REQUESTED'), 2)).toEqual(['return', 'reject']);
    expect(getRecallActions(recall('RETURNED'), 1)).toEqual(['confirm', 'send-back']);
    expect(getRecallActions(recall('RETURNED'), 2)).toEqual([]);
    expect(getRecallActions(recall('REQUESTED'), 3)).toEqual([]);
    for (const closed of ['CONFIRMED', 'CANCELLED', 'REJECTED'] as const) {
      expect([1, 2].flatMap((id) => getRecallActions(recall(closed), id))).toEqual([]);
    }
  });

  it('marks only unreturned recalls past their due date as overdue', () => {
    expect(isRecallOverdue(recall('REQUESTED'), '2026-12-11')).toBe(true);
    expect(isRecallOverdue(recall('REQUESTED'), '2026-12-10')).toBe(false);
    expect(isRecallOverdue(recall('RETURNED'), '2026-12-11')).toBe(false);
    expect(isRecallOverdue(recall('REQUESTED', { dueOn: null }), '2026-12-11')).toBe(false);
  });

  it('counts the latest return and ignores one that was sent back', () => {
    expect(getReturnedQuantity(recall('REQUESTED'), 6)).toBeNull();
    expect(getReturnedQuantity(recall('RETURNED', { returns: [attempt([5], 'x'), attempt([8, 7])] }), 6)).toBe(15);
    expect(getReturnedQuantity(recall('REQUESTED', { returns: [attempt([5], 'x')] }), 6)).toBeNull();
  });

  it('sums available stock without what is in transit or issued', () => {
    const holding = { id: 1, templateId: 6, custodianId: 2, serialFrom: '', serialTo: '', lockedByAllocationId: null, lockedByRecallId: null, temporaryDeclarationId: null, retailAgentId: null, lossReportId: null };
    const totals = sumAvailableStock({
      custodianId: 2,
      serialHoldings: [
        { ...holding, seqFrom: 1, seqTo: 10, status: 'AVAILABLE' },
        { ...holding, seqFrom: 21, seqTo: 25, status: 'AVAILABLE' },
        { ...holding, seqFrom: 11, seqTo: 20, status: 'IN_TRANSIT', lockedByRecallId: 1 },
        { ...holding, seqFrom: 26, seqTo: 30, status: 'ISSUED', temporaryDeclarationId: 1 },
        { ...holding, seqFrom: 31, seqTo: 35, status: 'WITH_AGENT', retailAgentId: 5 },
      ],
      quantityBalances: [
        { templateId: 7, custodianId: 2, managementUnitId: 3, availableQuantity: 4, inTransitQuantity: 9, issuedQuantity: 3, lostQuantity: 0, damagedQuantity: 0 },
        { templateId: 8, custodianId: 2, managementUnitId: 3, availableQuantity: 0, inTransitQuantity: 9, issuedQuantity: 3, lostQuantity: 0, damagedQuantity: 0 },
      ],
      agentBalances: [{ templateId: 7, custodianId: 2, retailAgentId: 5, heldQuantity: 6 }],
      agents: [{ id: 5, code: 'DL-5', name: 'An' }],
    });
    expect([...totals]).toEqual([[6, 15], [7, 4]]);
  });

  it('cuts a suggested range to what is still owed', () => {
    const schema = { prefix: 'AC-', suffix: null, sequenceLength: 5 };
    expect(suggestReturnRange({ seqFrom: 11, seqTo: 100 }, 20, schema)).toEqual({ serialFrom: 'AC-00011', serialTo: 'AC-00030' });
    expect(suggestReturnRange({ seqFrom: 11, seqTo: 15 }, 20, schema)).toEqual({ serialFrom: 'AC-00011', serialTo: 'AC-00015' });
  });

  it('knows the direct subordinates of each unit', () => {
    expect([1, 2, 3, 101].map((id) => getSubordinates(id).map((c) => c.id))).toEqual([[2, 3, 4], [101], [102], []]);
  });
});
