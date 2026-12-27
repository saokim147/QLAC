import { beforeEach, describe, expect, it } from 'vitest';
import {
  canActForCustodian,
  canEditTemplate,
  getAgentCustodians,
  getCounterpartCustodians,
  getSelectableCustodianIds,
  resolveActiveCustodianId,
} from '@/hooks/auth';
import { CUSTODIANS } from '@/reference-data';
import { useWorkspaceStore, type AllocateDraftPrefill } from '@/stores/workspace-store';

const sampleDraft: AllocateDraftPrefill = {
  templateId: 10,
  serialFrom: 'AA000001',
  serialTo: 'AA000050',
  fromCustodianId: 2,
};

describe('useWorkspaceStore', () => {
  beforeEach(() => {
    useWorkspaceStore.getState().reset();
  });

  it('selects a valid custodian and clears stale allocatePrefill when switching custodians', () => {
    const { selectCustodian, setAllocatePrefill } = useWorkspaceStore.getState();

    selectCustodian(2);
    setAllocatePrefill(sampleDraft);
    expect(useWorkspaceStore.getState().selectedCustodianId).toBe(2);
    expect(useWorkspaceStore.getState().allocatePrefill).toEqual(sampleDraft);

    selectCustodian(2);
    expect(useWorkspaceStore.getState().allocatePrefill).toEqual(sampleDraft);

    selectCustodian(3);
    expect(useWorkspaceStore.getState().selectedCustodianId).toBe(3);
    expect(useWorkspaceStore.getState().allocatePrefill).toBeNull();
  });

  it('ignores non-positive or non-integer custodian IDs', () => {
    const { selectCustodian } = useWorkspaceStore.getState();

    selectCustodian(0);
    selectCustodian(-1);
    selectCustodian(1.5);
    selectCustodian(Number.NaN);

    expect(useWorkspaceStore.getState().selectedCustodianId).toBeNull();
  });

  it('consumes allocatePrefill once and clears it from the store', () => {
    const { setAllocatePrefill, consumeAllocatePrefill } = useWorkspaceStore.getState();

    setAllocatePrefill(sampleDraft);
    expect(consumeAllocatePrefill()).toEqual(sampleDraft);
    expect(useWorkspaceStore.getState().allocatePrefill).toBeNull();
    expect(consumeAllocatePrefill()).toBeNull();
  });

  it('persists only selectedCustodianId via persist partialize', () => {
    const { selectCustodian, setAllocatePrefill } = useWorkspaceStore.getState();
    selectCustodian(4);
    setAllocatePrefill(sampleDraft);

    const partialize = useWorkspaceStore.persist.getOptions().partialize;
    expect(partialize).toBeDefined();
    expect(partialize!(useWorkspaceStore.getState())).toEqual({ selectedCustodianId: 4 });
  });

  it('resets selectedCustodianId and allocatePrefill', () => {
    const { selectCustodian, setAllocatePrefill, reset } = useWorkspaceStore.getState();
    selectCustodian(3);
    setAllocatePrefill(sampleDraft);

    reset();

    expect(useWorkspaceStore.getState().selectedCustodianId).toBeNull();
    expect(useWorkspaceStore.getState().allocatePrefill).toBeNull();
  });
});

describe('resolveActiveCustodianId', () => {
  it('returns selected custodian when allowed for the user', () => {
    expect(
      resolveActiveCustodianId(3, { viewableCustodianIds: [2, 3, 4], primaryCustodianId: 2 }),
    ).toBe(3);
  });

  it('falls back to primaryCustodianId when selection is null or disallowed', () => {
    expect(
      resolveActiveCustodianId(null, { viewableCustodianIds: [2, 3], primaryCustodianId: 3 }),
    ).toBe(3);
    expect(
      resolveActiveCustodianId(99, { viewableCustodianIds: [2, 3], primaryCustodianId: 3 }),
    ).toBe(3);
  });

  it('falls back to first allowed custodian or 1 when primaryCustodianId is null', () => {
    expect(
      resolveActiveCustodianId(null, { viewableCustodianIds: [4, 101], primaryCustodianId: null }),
    ).toBe(4);
    expect(
      resolveActiveCustodianId(null, { viewableCustodianIds: [], primaryCustodianId: null }),
    ).toBe(1);
    expect(resolveActiveCustodianId(2, undefined)).toBe(1);
  });

  it('lets a user select every custodian they view but act only where the permission reaches', () => {
    const officer = {
      viewableCustodianIds: CUSTODIANS.map((c) => c.id),
      primaryCustodianId: 1,
      permissions: { 'stock.receive': [1], 'stock.recall': [1, 2] },
    };
    expect(getSelectableCustodianIds(officer)).toEqual(CUSTODIANS.map((c) => c.id));
    expect(resolveActiveCustodianId(4, officer)).toBe(4);
    expect(resolveActiveCustodianId(99, officer)).toBe(1);
    expect(canActForCustodian(officer, 'stock.receive', 2)).toBe(false);
    expect(canActForCustodian(officer, 'stock.recall', 2)).toBe(true);
    expect(canActForCustodian(officer, 'stock.allocate', 1)).toBe(false);
  });

  it('keeps a member company and a department on their own custodian', () => {
    for (const id of [2, 101]) {
      const operator = { viewableCustodianIds: [id], primaryCustodianId: id };
      expect(getSelectableCustodianIds(operator)).toEqual([id]);
      expect(resolveActiveCustodianId(1, operator)).toBe(id);
    }
  });
});

describe('units a member company deals with', () => {
  const company = {
    allowedCustodianIds: [2],
    viewableCustodianIds: [2],
    permissions: { 'catalog.write': [2], 'agents.manage': [2] },
  };

  it('filters documents by itself, its superior and its direct subordinates', () => {
    expect(getCounterpartCustodians(company).map((c) => c.id)).toEqual([1, 2, 101]);
  });

  it('sees agents of itself and everything below it, and of any unit it may manage', () => {
    expect(getAgentCustodians(company).map((c) => c.id)).toEqual([2, 101]);
    expect(
      getAgentCustodians({ ...company, permissions: { 'agents.manage': [2, 3] } }).map((c) => c.id),
    ).toEqual([2, 3, 101]);
  });

  it('edits only the templates locked to it', () => {
    expect(canEditTemplate(company, { ownershipScope: 'BRANCH_LOCKED', ownerUnitId: 2 })).toBe(true);
    expect(canEditTemplate(company, { ownershipScope: 'BRANCH_LOCKED', ownerUnitId: 3 })).toBe(false);
    expect(canEditTemplate(company, { ownershipScope: 'HQ_SHARED', ownerUnitId: null })).toBe(false);
  });
});
