import { normalizeOptionalString, request } from '@/api/client';
import type {
  AdjustAllocationRequest,
  Allocation,
  AllocationLineInput,
  AllocationQueryFilter,
  AllocationRequest,
  AllocationRequestQueryFilter,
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
  RecordStockReceiptRequest,
  ReturnRecallRequest,
  StockReceipt,
  SubmitAllocationRequest,
} from '@/types/custody';

// Stock Receipts

function sanitizeStockReceiptPayload(input: RecordStockReceiptRequest): RecordStockReceiptRequest {
  return {
    ...input,
    code: input.code.trim(),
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

// Allocations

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
    code: input.code.trim(),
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

// Allocation Requests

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

// Recalls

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

// Custodian Stock

export function getCustodianStock(custodianId: number) {
  return request<CustodianStock>({ url: `/custody/custodians/${custodianId}/stock` });
}
