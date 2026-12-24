import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  adjustAllocation,
  confirmAllocation,
  createAllocation,
  createRecall,
  decideRecall,
  getCustodianStock,
  listAllocations,
  listRecalls,
  listStockReceipts,
  recordStockReceipt,
  returnRecall,
} from '@/api/custody';
import type {
  AdjustAllocationRequest,
  Allocation,
  AllocationQueryFilter,
  ConfirmAllocationReceiptRequest,
  CreateAllocationRequest,
  CreateRecallRequest,
  CustodianStock,
  Recall,
  RecallDecision,
  RecallDecisionRequest,
  RecallQueryFilter,
  RecordStockReceiptRequest,
  ReturnRecallRequest,
  StockReceipt,
} from '@/types/custody';

/** Cache keys of the Custody module; invalidating a prefix refreshes every variant below it. */
export const custodyKeys = {
  stock: ['custody', 'stock'] as const,
  custodianStock: (custodianId: number) => ['custody', 'stock', custodianId] as const,
  stockReceipts: ['custody', 'stock-receipts'] as const,
  allocations: ['custody', 'allocations'] as const,
  allocationList: (filter?: AllocationQueryFilter) =>
    ['custody', 'allocations', 'list', filter ?? {}] as const,
  recalls: ['custody', 'recalls'] as const,
  recallList: (filter: RecallQueryFilter) => ['custody', 'recalls', 'list', filter] as const,
  pendingConfirmations: (custodianId: number) =>
    ['custody', 'allocations', 'list', { fromCustodianId: null, toCustodianId: custodianId, status: 'PENDING_CONFIRMATION' }] as const,
};

export function useStockReceipts() {
  return useQuery<StockReceipt[]>({
    queryKey: custodyKeys.stockReceipts,
    queryFn: listStockReceipts,
  });
}

/** The allocations list; the query key carries the whole filter, so changing it refetches. */
export function useAllocations(filter?: AllocationQueryFilter) {
  return useQuery<Allocation[]>({
    queryKey: custodyKeys.allocationList(filter),
    queryFn: () => listAllocations(filter),
  });
}

/** Count of allocations awaiting the given custodian's confirmation (drives the nav badge). */
export function usePendingAllocationCount(custodianId: number) {
  return useQuery<Allocation[], Error, number>({
    queryKey: custodyKeys.pendingConfirmations(custodianId),
    queryFn: () => listAllocations({ toCustodianId: custodianId, status: 'PENDING_CONFIRMATION' }),
    select: (allocations) => allocations.length,
    staleTime: 0,
  });
}

export function useRecalls(filter: RecallQueryFilter, enabled = true) {
  return useQuery<Recall[]>({
    queryKey: custodyKeys.recallList(filter),
    queryFn: () => listRecalls(filter),
    enabled,
  });
}

/** Recalls waiting for this custodian: ones it must return and returns it must confirm. */
export function usePendingRecalls(custodianId: number) {
  const toReturn = useRecalls({ subordinateCustodianId: custodianId, status: 'REQUESTED' });
  const toConfirm = useRecalls({ superiorCustodianId: custodianId, status: 'RETURNED' });
  return {
    data: [...(toReturn.data ?? []), ...(toConfirm.data ?? [])],
    isPending: toReturn.isPending || toConfirm.isPending,
    error: toReturn.error ?? toConfirm.error,
  };
}

export function useCustodianStock(custodianId: number | null | undefined, enabled = true) {
  return useQuery<CustodianStock>({
    queryKey: custodyKeys.custodianStock(custodianId ?? 0),
    queryFn: () => getCustodianStock(custodianId as number),
    enabled: enabled && custodianId != null,
  });
}

// Mutations — every write refreshes the lists (and stock views) that show its results.

export function useRecordStockReceipt() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: RecordStockReceiptRequest) => recordStockReceipt(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: custodyKeys.stockReceipts });
      void queryClient.invalidateQueries({ queryKey: custodyKeys.stock });
    },
  });
}

export function useCreateAllocation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateAllocationRequest) => createAllocation(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: custodyKeys.allocations });
      void queryClient.invalidateQueries({ queryKey: custodyKeys.stock });
    },
  });
}

/** Refreshes even after a failure: the recipient may have confirmed in the meantime. */
export function useAdjustAllocation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: AdjustAllocationRequest }) =>
      adjustAllocation(id, payload),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: custodyKeys.allocations });
      void queryClient.invalidateQueries({ queryKey: custodyKeys.stock });
    },
  });
}

/** Refreshes even after a failure: the sender may have adjusted the allocation in the meantime. */
export function useConfirmAllocation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: ConfirmAllocationReceiptRequest }) =>
      confirmAllocation(id, payload),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: custodyKeys.allocations });
      void queryClient.invalidateQueries({ queryKey: custodyKeys.stock });
    },
  });
}

/** Refreshes recalls and stock even after a failure: a 409 means the screen was out of date. */
function useRecallMutation<TVariables, TResult>(mutationFn: (variables: TVariables) => Promise<TResult>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: custodyKeys.recalls });
      void queryClient.invalidateQueries({ queryKey: custodyKeys.stock });
    },
  });
}

export function useCreateRecall() {
  return useRecallMutation((payload: CreateRecallRequest) => createRecall(payload));
}

export function useReturnRecall() {
  return useRecallMutation(({ id, payload }: { id: number; payload: ReturnRecallRequest }) =>
    returnRecall(id, payload),
  );
}

export function useDecideRecall() {
  return useRecallMutation(
    ({ id, decision, payload }: { id: number; decision: RecallDecision; payload: RecallDecisionRequest }) =>
      decideRecall(id, decision, payload),
  );
}
