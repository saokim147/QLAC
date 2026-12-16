import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { confirmAllocation, createAllocation, getCustodianStock, listAllocations, listStockReceipts, recordStockReceipt } from '@/api/custody';
import type {
  Allocation,
  AllocationQueryFilter,
  ConfirmAllocationReceiptRequest,
  CreateAllocationRequest,
  CustodianStock,
  RecordStockReceiptRequest,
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

export function useConfirmAllocation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: ConfirmAllocationReceiptRequest }) =>
      confirmAllocation(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: custodyKeys.allocations });
      void queryClient.invalidateQueries({ queryKey: custodyKeys.stock });
    },
  });
}
