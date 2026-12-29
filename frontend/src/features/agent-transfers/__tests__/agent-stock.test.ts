import { describe, expect, it } from 'vitest';
import type { CustodianStock, SerialHolding } from '@/types/custody';
import { getFreeStock, listAgentStock, sumHeldByAgents } from '../agent-stock';

const holding = (seqFrom: number, seqTo: number, status: SerialHolding['status'], retailAgentId: number | null) => ({
  id: seqFrom,
  templateId: 6,
  custodianId: 2,
  seqFrom,
  seqTo,
  serialFrom: `S${seqFrom}`,
  serialTo: `S${seqTo}`,
  status,
  lockedByAllocationId: null,
  lockedByRecallId: null,
  temporaryDeclarationId: status === 'ISSUED' ? 1 : null,
  lossReportId: null,
  retailAgentId,
});

const stock: CustodianStock = {
  custodianId: 2,
  serialHoldings: [
    holding(1, 10, 'AVAILABLE', null),
    holding(11, 15, 'WITH_AGENT', 5),
    holding(16, 17, 'ISSUED', 5),
    holding(18, 20, 'WITH_AGENT', 5),
    holding(21, 21, 'ISSUED', 8),
  ],
  quantityBalances: [
    { templateId: 7, custodianId: 2, managementUnitId: 3, availableQuantity: 4, inTransitQuantity: 0, issuedQuantity: 1, lostQuantity: 0, damagedQuantity: 0 },
  ],
  agentBalances: [
    { templateId: 7, custodianId: 2, retailAgentId: 5, heldQuantity: 6 },
    { templateId: 7, custodianId: 2, retailAgentId: 8, heldQuantity: 2 },
  ],
  agents: [
    { id: 5, code: 'DL-5', name: 'An' },
    { id: 8, code: 'DL-8', name: 'Bình' },
  ],
};

describe('agent stock', () => {
  it('separates what the unit can use from what each agent holds', () => {
    expect([...getFreeStock(stock, null).totals]).toEqual([[6, 10], [7, 4]]);
    expect([...getFreeStock(stock, 5).totals]).toEqual([[6, 8], [7, 6]]);
    expect([...getFreeStock(stock, 8).totals]).toEqual([[7, 2]]);
    expect(getFreeStock(undefined, 5).totals.size).toBe(0);
  });

  it('lists one row per agent and template without what was sold', () => {
    expect(listAgentStock(stock).map((r) => [r.agent.code, r.templateId, r.quantity, r.holdings.length])).toEqual([
      ['DL-5', 6, 8, 2],
      ['DL-5', 7, 6, 0],
      ['DL-8', 7, 2, 0],
    ]);
    expect(sumHeldByAgents(stock, 7)).toBe(8);
  });
});
