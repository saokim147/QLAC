import { normalizeOptionalString, request } from '@/api/client';
import type { PagedList } from '@/types/api';
import type {
  AdjustAllocationRequest,
  AgencyContractInput,
  AgentTransfer,
  Allocation,
  AllocationLineInput,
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

function sanitizeStockReceiptPayload(input: RecordStockReceiptRequest): RecordStockReceiptRequest {
  return {
    ...input,
    recordedBy: input.recordedBy.trim(),
    attachmentRef: normalizeOptionalString(input.attachmentRef),
    lines: input.lines.map((line) => ({
      ...line,
      printBatchId: line.printBatchId ?? null,
      serialFrom: normalizeOptionalString(line.serialFrom),
      serialTo: normalizeOptionalString(line.serialTo),
    })),
  };
}

export function listStockReceipts() {
  return request<StockReceipt[]>({ url: '/custody/stock-receipts' });
}

export function getStockReceipt(id: number) {
  return request<StockReceipt>({ url: `/custody/stock-receipts/${id}` });
}

export function recordStockReceipt(payload: RecordStockReceiptRequest) {
  return request<number>({
    url: '/custody/stock-receipts',
    method: 'POST',
    data: sanitizeStockReceiptPayload(payload),
  });
}

function sanitizeAllocationLines(lines: AllocationLineInput[]): AllocationLineInput[] {
  return lines.map((line) => ({
    ...line,
    serialFrom: normalizeOptionalString(line.serialFrom),
    serialTo: normalizeOptionalString(line.serialTo),
  }));
}

function sanitizeAllocationPayload(input: CreateAllocationRequest): CreateAllocationRequest {
  return {
    ...input,
    recordedBy: input.recordedBy.trim(),
    receivingAgentCode: normalizeOptionalString(input.receivingAgentCode),
    lines: sanitizeAllocationLines(input.lines),
  };
}

export function listAllocations(filter?: AllocationQueryFilter) {
  return request<Allocation[]>({
    url: '/custody/allocations',
    params: {
      fromCustodianId: filter?.fromCustodianId ?? undefined,
      toCustodianId: filter?.toCustodianId ?? undefined,
      status: filter?.status || undefined,
    },
  });
}

export function getAllocation(id: number) {
  return request<Allocation>({ url: `/custody/allocations/${id}` });
}

export function createAllocation(payload: CreateAllocationRequest) {
  return request<number>({
    url: '/custody/allocations',
    method: 'POST',
    data: sanitizeAllocationPayload(payload),
  });
}

export function adjustAllocation(id: number, payload: AdjustAllocationRequest) {
  return request<void>({
    url: `/custody/allocations/${id}/adjust`,
    method: 'POST',
    data: {
      ...payload,
      reason: payload.reason.trim(),
      receivingAgentCode: normalizeOptionalString(payload.receivingAgentCode),
      lines: sanitizeAllocationLines(payload.lines),
    },
  });
}

export function confirmAllocation(id: number, payload: ConfirmAllocationReceiptRequest) {
  return request<void>({
    url: `/custody/allocations/${id}/confirm`,
    method: 'POST',
    data: {
      confirmedByCustodianId: payload.confirmedByCustodianId,
      confirmedBy: payload.confirmedBy.trim(),
      expectedAdjustments: payload.expectedAdjustments,
    },
  });
}

export function listAllocationRequests(filter?: AllocationRequestQueryFilter) {
  return request<AllocationRequest[]>({
    url: '/custody/allocation-requests',
    params: {
      superiorCustodianId: filter?.superiorCustodianId ?? undefined,
      requestingCustodianId: filter?.requestingCustodianId ?? undefined,
      status: filter?.status ?? undefined,
    },
  });
}

export function getAllocationRequest(id: number) {
  return request<AllocationRequest>({ url: `/custody/allocation-requests/${id}` });
}

export function submitAllocationRequest(payload: SubmitAllocationRequest) {
  return request<number>({
    url: '/custody/allocation-requests',
    method: 'POST',
    data: {
      ...payload,
      receivingAgentCode: normalizeOptionalString(payload.receivingAgentCode),
      note: normalizeOptionalString(payload.note),
    },
  });
}

export function closeAllocationRequest(id: number, step: CloseRequestStep, payload: CloseAllocationRequestBody) {
  return request<void>({ url: `/custody/allocation-requests/${id}/${step}`, method: 'POST', data: payload });
}

export function listRecalls(filter?: RecallQueryFilter) {
  return request<Recall[]>({
    url: '/custody/recalls',
    params: {
      superiorCustodianId: filter?.superiorCustodianId ?? undefined,
      subordinateCustodianId: filter?.subordinateCustodianId ?? undefined,
      status: filter?.status ?? undefined,
    },
  });
}

export function getRecall(id: number) {
  return request<Recall>({ url: `/custody/recalls/${id}` });
}

export function createRecall(payload: CreateRecallRequest) {
  return request<number>({ url: '/custody/recalls', method: 'POST', data: payload });
}

export function returnRecall(id: number, payload: ReturnRecallRequest) {
  return request<void>({
    url: `/custody/recalls/${id}/return`,
    method: 'POST',
    data: {
      ...payload,
      scheduleRef: normalizeOptionalString(payload.scheduleRef),
      shortfallReason: normalizeOptionalString(payload.shortfallReason),
      lines: payload.lines.map((line) => ({
        ...line,
        serialFrom: normalizeOptionalString(line.serialFrom),
        serialTo: normalizeOptionalString(line.serialTo),
      })),
    },
  });
}

export function decideRecall(id: number, decision: RecallDecision, payload: RecallDecisionRequest) {
  return request<void>({ url: `/custody/recalls/${id}/${decision}`, method: 'POST', data: payload });
}

export function listLossReports(filter?: LossReportQueryFilter) {
  return request<LossReport[]>({
    url: '/custody/loss-reports',
    params: {
      custodianId: filter?.custodianId ?? undefined,
      approverCustodianId: filter?.approverCustodianId ?? undefined,
      status: filter?.status ?? undefined,
    },
  });
}

export function getLossReport(id: number) {
  return request<LossReport>({ url: `/custody/loss-reports/${id}` });
}

export function recordLossReport(payload: RecordLossReportRequest) {
  return request<number>({ url: '/custody/loss-reports', method: 'POST', data: payload });
}

export function decideLossReport(id: number, decision: LossDecision, payload: LossDecisionRequest) {
  return request<void>({ url: `/custody/loss-reports/${id}/${decision}`, method: 'POST', data: payload });
}

export function listTemporaryDeclarations(filter?: TemporaryDeclarationQueryFilter) {
  return request<TemporaryDeclaration[]>({
    url: '/custody/temporary-declarations',
    params: {
      holderCustodianId: filter?.holderCustodianId ?? undefined,
      status: filter?.status ?? undefined,
    },
  });
}

export function recordTemporaryDeclaration(payload: RecordTemporaryDeclarationRequest) {
  return request<number>({ url: '/custody/temporary-declarations', method: 'POST', data: payload });
}

export function cancelTemporaryDeclaration(id: number, payload: CancelTemporaryDeclarationRequest) {
  return request<void>({ url: `/custody/temporary-declarations/${id}/cancel`, method: 'POST', data: payload });
}

export function listAgentTransfers(custodianId: number) {
  return request<AgentTransfer[]>({ url: '/custody/agent-transfers', params: { custodianId } });
}

export function getAgentTransfer(id: number) {
  return request<AgentTransfer>({ url: `/custody/agent-transfers/${id}` });
}

export function recordAgentTransfer(payload: RecordAgentTransferRequest) {
  return request<number>({
    url: '/custody/agent-transfers',
    method: 'POST',
    data: { ...payload, note: normalizeOptionalString(payload.note) },
  });
}

export function findSerial(serial: string) {
  return request<SerialMatch[]>({ url: '/custody/serials', params: { serial } });
}

export function getCustodianStock(custodianId: number) {
  return request<CustodianStock>({ url: `/custody/custodians/${custodianId}/stock` });
}

export function getUsageReport(query: UsageReportQuery) {
  return request<UsageReport>({ url: '/custody/usage-report', params: query });
}

export function listRetailAgents(query: RetailAgentQuery) {
  return request<PagedList<RetailAgent>>({ url: '/custody/retail-agents', params: query });
}

export function registerRetailAgent(payload: RegisterRetailAgentRequest) {
  return request<number>({ url: '/custody/retail-agents', method: 'POST', data: payload });
}

export function updateRetailAgent(id: number, payload: UpdateRetailAgentRequest) {
  return request<void>({ url: `/custody/retail-agents/${id}`, method: 'PUT', data: payload });
}

export function addAgencyContract(agentId: number, payload: AgencyContractInput) {
  return request<void>({ url: `/custody/retail-agents/${agentId}/contracts`, method: 'POST', data: payload });
}

export function terminateAgencyContract(agentId: number, contractId: number, payload: TerminateAgencyContractRequest) {
  return request<void>({
    url: `/custody/retail-agents/${agentId}/contracts/${contractId}/terminate`,
    method: 'POST',
    data: payload,
  });
}
