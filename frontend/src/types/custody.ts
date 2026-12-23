export type AllocationStatus = 'PENDING_CONFIRMATION' | 'CONFIRMED';
export type HoldingStatus = 'AVAILABLE' | 'IN_TRANSIT';

export interface StockReceiptLine {
  id: number;
  stockReceiptId: number;
  printBatchId: number | null;
  templateId: number;
  quantity: number;
  packagingUnitId: number;
  serialCount: number | null;
  seqFrom: number | null;
  seqTo: number | null;
  serialFrom: string | null;
  serialTo: string | null;
  unitPrice: number;
}

export interface StockReceipt {
  id: number;
  code: string;
  receivingCustodianId: number;
  receivedOn: string; // YYYY-MM-DD
  recordedBy: string;
  attachmentRef: string | null;
  lines: StockReceiptLine[];
}

export interface StockReceiptLineInput {
  templateId: number;
  quantity: number;
  packagingUnitId: number;
  unitPrice: number;
  printBatchId?: number | null;
  serialFrom?: string | null;
  serialTo?: string | null;
}

export interface RecordStockReceiptRequest {
  code: string;
  receivingCustodianId: number;
  receivedOn: string;
  recordedBy: string;
  lines: StockReceiptLineInput[];
  attachmentRef?: string | null;
}

export interface AllocationLine {
  id: number;
  allocationId: number;
  templateId: number;
  quantity: number;
  packagingUnitId: number;
  serialCount: number | null;
  seqFrom: number | null;
  seqTo: number | null;
  serialFrom: string | null;
  serialTo: string | null;
}

export interface Allocation {
  id: number;
  code: string;
  fromCustodianId: number;
  toCustodianId: number;
  receivingAgentCode: string | null;
  allocatedOn: string; // YYYY-MM-DD
  status: AllocationStatus;
  recordedBy: string;
  confirmedBy: string | null;
  confirmedAt: string | null; // ISO-8601 DateTimeOffset
  lines: AllocationLine[];
}

export interface AllocationLineInput {
  templateId: number;
  quantity: number;
  packagingUnitId: number;
  serialFrom?: string | null;
  serialTo?: string | null;
}

export interface CreateAllocationRequest {
  code: string;
  fromCustodianId: number;
  toCustodianId: number;
  allocatedOn: string;
  recordedBy: string;
  lines: AllocationLineInput[];
  receivingAgentCode?: string | null;
}

export interface ConfirmAllocationReceiptRequest {
  confirmedByCustodianId: number;
  confirmedBy: string;
}

/** Server-side filter of the allocations list; a field left out (or null) is not applied. */
export interface AllocationQueryFilter {
  fromCustodianId?: number | null;
  toCustodianId?: number | null;
  status?: AllocationStatus | '' | null;
}

export type RecallStatus = 'REQUESTED' | 'RETURNED' | 'CONFIRMED' | 'CANCELLED' | 'REJECTED';

export interface RecallLine {
  id: number;
  templateId: number;
  /** Serials for SERIALIZED templates, management units for QUANTITY ones. */
  quantity: number;
}

export interface RecallReturnLine {
  id: number;
  templateId: number;
  quantity: number;
  serialFrom: string | null;
  serialTo: string | null;
}

export interface RecallReturn {
  id: number;
  returnedOn: string;
  scheduleRef: string | null;
  shortfallReason: string | null;
  returnedBy: string;
  returnedAt: string;
  sentBackBy: string | null;
  sentBackAt: string | null;
  sentBackReason: string | null;
  lines: RecallReturnLine[];
}

export interface Recall {
  id: number;
  code: string;
  superiorCustodianId: number;
  subordinateCustodianId: number;
  requestedOn: string;
  dueOn: string | null;
  reason: string;
  status: RecallStatus;
  requestedBy: string;
  requestedAt: string;
  closedBy: string | null;
  closedAt: string | null;
  closeReason: string | null;
  lines: RecallLine[];
  /** Every return attempt, oldest first. */
  returns: RecallReturn[];
}

export interface CreateRecallRequest {
  code: string;
  superiorCustodianId: number;
  subordinateCustodianId: number;
  requestedOn: string;
  dueOn: string | null;
  reason: string;
  lines: Array<{ templateId: number; quantity: number }>;
}

export interface ReturnRecallRequest {
  actingCustodianId: number;
  returnedOn: string;
  scheduleRef: string | null;
  shortfallReason: string | null;
  lines: Array<{
    templateId: number;
    quantity: number | null;
    serialFrom: string | null;
    serialTo: string | null;
  }>;
}

export type RecallDecision = 'confirm' | 'send-back' | 'cancel' | 'reject';

export interface RecallDecisionRequest {
  actingCustodianId: number;
  /** Required for every decision except confirm. */
  reason?: string;
}

export interface RecallQueryFilter {
  superiorCustodianId?: number | null;
  subordinateCustodianId?: number | null;
  status?: RecallStatus | null;
}

export interface SerialHolding {
  id: number;
  templateId: number;
  custodianId: number;
  seqFrom: number;
  seqTo: number;
  serialFrom: string;
  serialTo: string;
  status: HoldingStatus;
  lockedByAllocationId: number | null;
  lockedByRecallId: number | null;
}

export interface QuantityBalance {
  templateId: number;
  custodianId: number;
  managementUnitId: number;
  availableQuantity: number;
  inTransitQuantity: number;
}

export interface CustodianStock {
  custodianId: number;
  serialHoldings: SerialHolding[];
  quantityBalances: QuantityBalance[];
}
