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
  /** The request this allocation answers; null when made without one. */
  allocationRequestId: number | null;
  receivingAgentCode: string | null;
  allocatedOn: string; // YYYY-MM-DD
  status: AllocationStatus;
  recordedBy: string;
  confirmedBy: string | null;
  confirmedAt: string | null; // ISO-8601 DateTimeOffset
  lines: AllocationLine[];
  /** Every correction made before confirmation, oldest first. */
  adjustments: AllocationAdjustment[];
}

/** A correction of an allocation; `previous*` is what the allocation said before it. */
export interface AllocationAdjustment {
  id: number;
  reason: string;
  adjustedBy: string;
  adjustedAt: string; // ISO-8601 DateTimeOffset
  previousToCustodianId: number;
  previousReceivingAgentCode: string | null;
  previousLines: Array<
    Pick<AllocationLine, 'id' | 'templateId' | 'quantity' | 'packagingUnitId' | 'serialFrom' | 'serialTo'>
  >;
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
  allocationRequestId?: number | null;
}

/** Replaces the allocation's recipient, agent and lines completely. */
export interface AdjustAllocationRequest {
  actingCustodianId: number;
  toCustodianId: number;
  reason: string;
  lines: AllocationLineInput[];
  receivingAgentCode?: string | null;
}

export interface ConfirmAllocationReceiptRequest {
  confirmedByCustodianId: number;
  confirmedBy: string;
  /** How many adjustments the user has seen; the server refuses if there are more. */
  expectedAdjustments?: number;
}

/** Server-side filter of the allocations list; a field left out (or null) is not applied. */
export interface AllocationQueryFilter {
  fromCustodianId?: number | null;
  toCustodianId?: number | null;
  status?: AllocationStatus | '' | null;
}

export type AllocationRequestStatus = 'REQUESTED' | 'ALLOCATED' | 'REJECTED' | 'WITHDRAWN';

/** A subordinate asking its direct superior for stock. */
export interface AllocationRequest {
  id: number;
  code: string;
  requestingCustodianId: number;
  superiorCustodianId: number;
  receivingAgentCode: string | null;
  requestedOn: string; // YYYY-MM-DD
  note: string | null;
  status: AllocationRequestStatus;
  requestedBy: string;
  requestedAt: string;
  closedBy: string | null;
  closedAt: string | null;
  closeReason: string | null;
  lines: AllocationRequestLine[];
  /** What the superior gave, once it did. */
  allocation: Allocation | null;
}

export interface AllocationRequestLine {
  id: number;
  templateId: number;
  /** Serials for SERIALIZED templates, management units for QUANTITY ones. */
  quantity: number;
}

export interface SubmitAllocationRequest {
  code: string;
  requestingCustodianId: number;
  requestedOn: string;
  lines: Array<{ templateId: number; quantity: number }>;
  receivingAgentCode?: string | null;
  note?: string | null;
}

export type CloseRequestStep = 'reject' | 'withdraw';

export interface CloseAllocationRequestBody {
  actingCustodianId: number;
  reason: string;
}

export interface AllocationRequestQueryFilter {
  superiorCustodianId?: number | null;
  requestingCustodianId?: number | null;
  status?: AllocationRequestStatus | null;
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
