import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { catalogKeys } from '@/hooks/catalog';
import {
  addAgencyContract,
  adjustAllocation,
  cancelTemporaryDeclaration,
  closeAllocationRequest,
  confirmAllocation,
  createAllocation,
  createRecall,
  decideLossReport,
  decideRecall,
  findSerial,
  getAgentTransfer,
  getAllocation,
  getAllocationRequest,
  getCustodianStock,
  getLossReport,
  getRecall,
  getStockReceipt,
  getUsageReport,
  listAgentTransfers,
  listAllocationRequests,
  listAllocations,
  listLossReports,
  listRecalls,
  listRetailAgents,
  listStockReceipts,
  listTemporaryDeclarations,
  recordAgentTransfer,
  recordLossReport,
  recordStockReceipt,
  recordTemporaryDeclaration,
  registerRetailAgent,
  returnRecall,
  submitAllocationRequest,
  terminateAgencyContract,
  updateRetailAgent,
} from '@/api/custody';
import type { PagedList } from '@/types/api';
import type {
  AdjustAllocationRequest,
  AgencyContractInput,
  AgentTransfer,
  Allocation,
  AllocationQueryFilter,
  AllocationRequest,
  AllocationRequestQueryFilter,
  CancelTemporaryDeclarationRequest,
  CloseAllocationRequestBody,
  CloseRequestStep,
  ConfirmAllocationReceiptRequest,
  CreateAllocationRequest,
  CreateRecallRequest,
  CustodianStock,
  Recall,
  RecallDecision,
  RecallDecisionRequest,
  RecallQueryFilter,
  RecordAgentTransferRequest,
  RecordStockReceiptRequest,
  RecordTemporaryDeclarationRequest,
  RegisterRetailAgentRequest,
  RetailAgent,
  RetailAgentQuery,
  ReturnRecallRequest,
  SerialMatch,
  StockReceipt,
  SubmitAllocationRequest,
  TemporaryDeclaration,
  TemporaryDeclarationQueryFilter,
  TerminateAgencyContractRequest,
  UpdateRetailAgentRequest,
  UsageReport,
  UsageReportQuery,
  LossDecision,
  LossDecisionRequest,
  LossReport,
  LossReportQueryFilter,
  RecordLossReportRequest,
} from '@/types/custody';

export const custodyKeys = {
  stock: ['custody', 'stock'] as const,
  custodianStock: (custodianId: number) => ['custody', 'stock', custodianId] as const,
  serial: (serial: string) => ['custody', 'stock', 'serial', serial] as const,
  usageReport: (query: UsageReportQuery) => ['custody', 'stock', 'usage-report', query] as const,
  agents: ['custody', 'retail-agents'] as const,
  agentList: (query: RetailAgentQuery) => ['custody', 'retail-agents', 'list', query] as const,
  agentTransfers: ['custody', 'agent-transfers'] as const,
  agentTransferList: (custodianId: number) => ['custody', 'agent-transfers', 'list', custodianId] as const,
  declarations: ['custody', 'temporary-declarations'] as const,
  declarationList: (filter: TemporaryDeclarationQueryFilter) =>
    ['custody', 'temporary-declarations', 'list', filter] as const,
  stockReceipts: ['custody', 'stock-receipts'] as const,
  allocations: ['custody', 'allocations'] as const,
  allocationList: (filter?: AllocationQueryFilter) =>
    ['custody', 'allocations', 'list', filter ?? {}] as const,
  requests: ['custody', 'allocation-requests'] as const,
  requestList: (filter: AllocationRequestQueryFilter) =>
    ['custody', 'allocation-requests', 'list', filter] as const,
  recalls: ['custody', 'recalls'] as const,
  recallList: (filter: RecallQueryFilter) => ['custody', 'recalls', 'list', filter] as const,
  lossReports: ['custody', 'loss-reports'] as const,
  lossReportList: (filter: LossReportQueryFilter) => ['custody', 'loss-reports', 'list', filter] as const,
  pendingConfirmations: (custodianId: number) =>
    ['custody', 'allocations', 'list', { fromCustodianId: null, toCustodianId: custodianId, status: 'PENDING_CONFIRMATION' }] as const,
};

async function savedCode(
  save: Promise<number>,
  load: (id: number) => Promise<{ code: string }>,
): Promise<string> {
  return load(await save).then((voucher) => voucher.code, () => '');
}

export function useStockReceipts() {
  return useQuery<StockReceipt[]>({
    queryKey: custodyKeys.stockReceipts,
    queryFn: listStockReceipts,
  });
}

export function useAllocations(filter?: AllocationQueryFilter) {
  return useQuery<Allocation[]>({
    queryKey: custodyKeys.allocationList(filter),
    queryFn: () => listAllocations(filter),
  });
}

export function usePendingAllocationCount(custodianId: number) {
  return useQuery<Allocation[], Error, number>({
    queryKey: custodyKeys.pendingConfirmations(custodianId),
    queryFn: () => listAllocations({ toCustodianId: custodianId, status: 'PENDING_CONFIRMATION' }),
    select: (allocations) => allocations.length,
    staleTime: 0,
  });
}

export function useAllocationRequests(filter: AllocationRequestQueryFilter) {
  return useQuery<AllocationRequest[]>({
    queryKey: custodyKeys.requestList(filter),
    queryFn: () => listAllocationRequests(filter),
  });
}

export function usePendingRequests(custodianId: number) {
  return useAllocationRequests({ superiorCustodianId: custodianId, status: 'REQUESTED' });
}

export function useRecalls(filter: RecallQueryFilter, enabled = true) {
  return useQuery<Recall[]>({
    queryKey: custodyKeys.recallList(filter),
    queryFn: () => listRecalls(filter),
    enabled,
  });
}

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

export function useSerialLookup(serial: string) {
  return useQuery<SerialMatch[]>({
    queryKey: custodyKeys.serial(serial),
    queryFn: () => findSerial(serial),
    enabled: serial !== '',
    staleTime: 0,
  });
}

export function useTemporaryDeclarations(filter: TemporaryDeclarationQueryFilter) {
  return useQuery<TemporaryDeclaration[]>({
    queryKey: custodyKeys.declarationList(filter),
    queryFn: () => listTemporaryDeclarations(filter),
  });
}

export function useRecordStockReceipt() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: RecordStockReceiptRequest) =>
      savedCode(recordStockReceipt(payload), getStockReceipt),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: custodyKeys.stockReceipts });
      void queryClient.invalidateQueries({ queryKey: catalogKeys.printBatches });
      void queryClient.invalidateQueries({ queryKey: custodyKeys.stock });
    },
  });
}

function useAllocationMutation<TVariables, TResult>(mutationFn: (variables: TVariables) => Promise<TResult>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: custodyKeys.allocations });
      void queryClient.invalidateQueries({ queryKey: custodyKeys.requests });
      void queryClient.invalidateQueries({ queryKey: custodyKeys.stock });
    },
  });
}

export function useCreateAllocation() {
  return useAllocationMutation((payload: CreateAllocationRequest) =>
    savedCode(createAllocation(payload), getAllocation),
  );
}

export function useAdjustAllocation() {
  return useAllocationMutation(({ id, payload }: { id: number; payload: AdjustAllocationRequest }) =>
    adjustAllocation(id, payload),
  );
}

export function useConfirmAllocation() {
  return useAllocationMutation(({ id, payload }: { id: number; payload: ConfirmAllocationReceiptRequest }) =>
    confirmAllocation(id, payload),
  );
}

export function useSubmitAllocationRequest() {
  return useAllocationMutation((payload: SubmitAllocationRequest) =>
    savedCode(submitAllocationRequest(payload), getAllocationRequest),
  );
}

export function useCloseAllocationRequest() {
  return useAllocationMutation(
    ({ id, step, payload }: { id: number; step: CloseRequestStep; payload: CloseAllocationRequestBody }) =>
      closeAllocationRequest(id, step, payload),
  );
}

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
  return useRecallMutation((payload: CreateRecallRequest) =>
    savedCode(createRecall(payload), getRecall),
  );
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

export function useLossReports(filter: LossReportQueryFilter, enabled = true) {
  return useQuery<LossReport[]>({
    queryKey: custodyKeys.lossReportList(filter),
    queryFn: () => listLossReports(filter),
    enabled,
  });
}

function useLossReportMutation<TVariables, TResult>(mutationFn: (variables: TVariables) => Promise<TResult>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: custodyKeys.lossReports });
      void queryClient.invalidateQueries({ queryKey: custodyKeys.stock });
    },
  });
}

export function useRecordLossReport() {
  return useLossReportMutation((payload: RecordLossReportRequest) =>
    savedCode(recordLossReport(payload), getLossReport),
  );
}

export function useDecideLossReport() {
  return useLossReportMutation(
    ({ id, decision, payload }: { id: number; decision: LossDecision; payload: LossDecisionRequest }) =>
      decideLossReport(id, decision, payload),
  );
}

function useDeclarationMutation<TVariables, TResult>(mutationFn: (variables: TVariables) => Promise<TResult>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: custodyKeys.declarations });
      void queryClient.invalidateQueries({ queryKey: custodyKeys.stock });
    },
  });
}

export function useRecordTemporaryDeclaration() {
  return useDeclarationMutation((payload: RecordTemporaryDeclarationRequest) => recordTemporaryDeclaration(payload));
}

export function useCancelTemporaryDeclaration() {
  return useDeclarationMutation(({ id, payload }: { id: number; payload: CancelTemporaryDeclarationRequest }) =>
    cancelTemporaryDeclaration(id, payload),
  );
}

export function useAgentTransfers(custodianId: number) {
  return useQuery<AgentTransfer[]>({
    queryKey: custodyKeys.agentTransferList(custodianId),
    queryFn: () => listAgentTransfers(custodianId),
  });
}

export function useRecordAgentTransfer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: RecordAgentTransferRequest) =>
      savedCode(recordAgentTransfer(payload), getAgentTransfer),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: custodyKeys.agentTransfers });
      void queryClient.invalidateQueries({ queryKey: custodyKeys.stock });
    },
  });
}

export function useUsageReport(query: UsageReportQuery) {
  return useQuery<UsageReport>({
    queryKey: custodyKeys.usageReport(query),
    queryFn: () => getUsageReport(query),
    enabled: query.from <= query.to,
    staleTime: 0,
  });
}

export function useRetailAgents(query: RetailAgentQuery, enabled = true) {
  return useQuery<PagedList<RetailAgent>>({
    queryKey: custodyKeys.agentList(query),
    queryFn: () => listRetailAgents(query),
    placeholderData: keepPreviousData,
    enabled,
  });
}

function useAgentMutation<TVariables, TResult>(mutationFn: (variables: TVariables) => Promise<TResult>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSettled: () => queryClient.invalidateQueries({ queryKey: custodyKeys.agents }),
  });
}

export function useRegisterRetailAgent() {
  return useAgentMutation((payload: RegisterRetailAgentRequest) => registerRetailAgent(payload));
}

export function useUpdateRetailAgent() {
  return useAgentMutation(({ id, payload }: { id: number; payload: UpdateRetailAgentRequest }) =>
    updateRetailAgent(id, payload),
  );
}

export function useAddAgencyContract() {
  return useAgentMutation(({ agentId, payload }: { agentId: number; payload: AgencyContractInput }) =>
    addAgencyContract(agentId, payload),
  );
}

export function useTerminateAgencyContract() {
  return useAgentMutation(
    ({ agentId, contractId, payload }: {
      agentId: number;
      contractId: number;
      payload: TerminateAgencyContractRequest;
    }) => terminateAgencyContract(agentId, contractId, payload),
  );
}
