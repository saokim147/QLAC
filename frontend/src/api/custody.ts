import { normalizeOptionalString, request } from '@/api/client';
import type {
  Allocation,
  AllocationQueryFilter,
  ConfirmAllocationReceiptRequest,
  CreateAllocationRequest,
  CustodianStock,
  RecordStockReceiptRequest,
  StockReceipt,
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

function sanitizeAllocationPayload(input: CreateAllocationRequest): CreateAllocationRequest {
  return {
    ...input,
    code: input.code.trim(),
    recordedBy: input.recordedBy.trim(),
    receivingAgentCode: normalizeOptionalString(input.receivingAgentCode),
    lines: input.lines.map((line) => ({
      ...line,
      serialFrom: normalizeOptionalString(line.serialFrom),
      serialTo: normalizeOptionalString(line.serialTo),
    })),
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

export function confirmAllocation(id: number, payload: ConfirmAllocationReceiptRequest) {
  return request<void>({
    url: `/custody/allocations/${id}/confirm`,
    method: 'POST',
    data: {
      confirmedByCustodianId: payload.confirmedByCustodianId,
      confirmedBy: payload.confirmedBy.trim(),
    },
  });
}

// Custodian Stock

export function getCustodianStock(custodianId: number) {
  return request<CustodianStock>({ url: `/custody/custodians/${custodianId}/stock` });
}
