import { describe, expect, it } from 'vitest';
import type { RetailAgent } from '@/types/custody';
import { describePeriod, findAgentByCode } from '../agent-helpers';

const agents = ['DL-AG-01', 'DL-AG-011'].map(
  (code, id): RetailAgent => ({ id, code, name: code, managingCustodianId: 2, hasActiveContract: false, contracts: [] }),
);

describe('agent lookup', () => {
  it('matches a typed code exactly, whatever its case and spacing', () => {
    expect(findAgentByCode(agents, ' dl-ag-01 ')?.code).toBe('DL-AG-01');
    expect(findAgentByCode(agents, 'DL-AG')).toBeUndefined();
  });

  it('shows a contract without an end date as open-ended', () => {
    expect(describePeriod({ startsOn: '2026-01-01', endsOn: '2026-12-31' })).toBe('2026-01-01 → 2026-12-31');
    expect(describePeriod({ startsOn: '2026-01-01', endsOn: null })).toBe('2026-01-01 → không thời hạn');
  });
});
