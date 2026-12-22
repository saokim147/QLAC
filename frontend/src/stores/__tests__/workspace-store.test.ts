import { beforeEach, describe, expect, it } from 'vitest';
import { getSelectableCustodianIds, resolveActiveCustodianId } from '@/hooks/auth';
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

    // Selecting the same custodian is a no-op and preserves the pending draft
    selectCustodian(2);
    expect(useWorkspaceStore.getState().allocatePrefill).toEqual(sampleDraft);

    // Switching to another custodian clears any custodian-scoped draft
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
      resolveActiveCustodianId(3, { allowedCustodianIds: [2, 3, 4], primaryCustodianId: 2 }),
    ).toBe(3);
  });

  it('falls back to primaryCustodianId when selection is null or disallowed', () => {
    expect(
      resolveActiveCustodianId(null, { allowedCustodianIds: [2, 3], primaryCustodianId: 3 }),
    ).toBe(3);
    expect(
      resolveActiveCustodianId(99, { allowedCustodianIds: [2, 3], primaryCustodianId: 3 }),
    ).toBe(3);
  });

  it('falls back to first allowed custodian or 1 when primaryCustodianId is null', () => {
    expect(
      resolveActiveCustodianId(null, { allowedCustodianIds: [4, 5], primaryCustodianId: null }),
    ).toBe(4);
    expect(
      resolveActiveCustodianId(null, { allowedCustodianIds: [], primaryCustodianId: null }),
    ).toBe(1);
    expect(resolveActiveCustodianId(2, undefined)).toBe(1);
  });

  it('lets an admin select any known custodian, not only assigned ones', () => {
    const admin = { allowedCustodianIds: [], primaryCustodianId: 1, isAdmin: true };
    expect(resolveActiveCustodianId(3, admin)).toBe(3);
    expect(resolveActiveCustodianId(99, admin)).toBe(1);
    expect(getSelectableCustodianIds(admin)).toEqual(CUSTODIANS.map((c) => c.id));
    expect(getSelectableCustodianIds({ ...admin, isAdmin: false, allowedCustodianIds: [2] })).toEqual([2]);
  });

  it('lets any onboarded user select every custodian, since roles never limit where they work', () => {
    const operator = { allowedCustodianIds: [2], primaryCustodianId: 2, isOnboarded: true };
    expect(getSelectableCustodianIds(operator)).toEqual(CUSTODIANS.map((c) => c.id));
    expect(resolveActiveCustodianId(null, operator)).toBe(2);
    expect(resolveActiveCustodianId(4, operator)).toBe(4);
  });
});
