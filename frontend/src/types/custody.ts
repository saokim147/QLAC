export type AllocationStatus = 'PENDING_CONFIRMATION' | 'CONFIRMED';
export type HoldingStatus = 'AVAILABLE' | 'IN_TRANSIT' | 'WITH_AGENT' | 'ISSUED';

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
  receivedOn: string;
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
  allocationRequestId: number | null;
  receivingAgentCode: string | null;
  allocatedOn: string;
  status: AllocationStatus;
  recordedBy: string;
  confirmedBy: string | null;
  confirmedAt: string | null;
  lines: AllocationLine[];
  adjustments: AllocationAdjustment[];
}

export interface AllocationAdjustment {
  id: number;
  reason: string;
  adjustedBy: string;
  adjustedAt: string;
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
  expectedAdjustments?: number;
}

export interface AllocationQueryFilter {
  fromCustodianId?: number | null;
  toCustodianId?: number | null;
  status?: AllocationStatus | '' | null;
}

export type AllocationRequestStatus = 'REQUESTED' | 'ALLOCATED' | 'REJECTED' | 'WITHDRAWN';

export interface AllocationRequest {
  id: number;
  code: string;
  requestingCustodianId: number;
  superiorCustodianId: number;
  receivingAgentCode: string | null;
  requestedOn: string;
  note: string | null;
  status: AllocationRequestStatus;
  requestedBy: string;
  requestedAt: string;
  closedBy: string | null;
  closedAt: string | null;
  closeReason: string | null;
  lines: AllocationRequestLine[];
  allocation: Allocation | null;
}

export interface AllocationRequestLine {
  id: number;
  templateId: number;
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
  reason?: string;
}

export interface RecallQueryFilter {
  superiorCustodianId?: number | null;
  subordinateCustodianId?: number | null;
  status?: RecallStatus | null;
}

export type TemporaryDeclarationStatus = 'RECORDED' | 'CANCELLED';
export type IssuanceSource = 'PHONE' | 'FAX' | 'QUICK_REPORT';

export interface TemporaryDeclarationLine {
  id: number;
  templateId: number;
  quantity: number;
  serialFrom: string | null;
  serialTo: string | null;
}

export interface TemporaryDeclaration {
  id: number;
  holderCustodianId: number;
  declaringCustodianId: number;
  retailAgentId: number | null;
  retailAgent: AgentRef | null;
  issuedAt: string;
  source: IssuanceSource;
  status: TemporaryDeclarationStatus;
  recordedBy: string;
  recordedAt: string;
  cancelledBy: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  lines: TemporaryDeclarationLine[];
}

export interface RecordTemporaryDeclarationRequest {
  declaringCustodianId: number;
  holderCustodianId: number;
  retailAgentId: number | null;
  issuedAt: string;
  source: IssuanceSource;
  lines: Array<{
    templateId: number;
    quantity: number | null;
    serialFrom: string | null;
    serialTo: string | null;
  }>;
}

export interface CancelTemporaryDeclarationRequest {
  actingCustodianId: number;
  reason: string;
}

export interface TemporaryDeclarationQueryFilter {
  holderCustodianId?: number | null;
  status?: TemporaryDeclarationStatus | null;
}

export type AgentTransferDirection = 'TO_AGENT' | 'FROM_AGENT';

export interface AgentTransfer {
  id: number;
  code: string;
  direction: AgentTransferDirection;
  custodianId: number;
  retailAgentId: number;
  retailAgent: AgentRef;
  transferredOn: string;
  note: string | null;
  recordedBy: string;
  recordedAt: string;
  lines: TemporaryDeclarationLine[];
}

export interface RecordAgentTransferRequest {
  code: string;
  direction: AgentTransferDirection;
  custodianId: number;
  retailAgentId: number;
  transferredOn: string;
  note: string | null;
  lines: RecordTemporaryDeclarationRequest['lines'];
}

export interface SerialMatch {
  serial: string;
  holding: SerialHolding;
  declaration: TemporaryDeclaration | null;
  agent: AgentRef | null;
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
  temporaryDeclarationId: number | null;
  retailAgentId: number | null;
}

export interface AgentQuantityBalance {
  templateId: number;
  custodianId: number;
  retailAgentId: number;
  heldQuantity: number;
}

export interface QuantityBalance {
  templateId: number;
  custodianId: number;
  managementUnitId: number;
  availableQuantity: number;
  inTransitQuantity: number;
  issuedQuantity: number;
}

export interface CustodianStock {
  custodianId: number;
  serialHoldings: SerialHolding[];
  quantityBalances: QuantityBalance[];
  agentBalances: AgentQuantityBalance[];
  agents: AgentRef[];
}

export type AgencyContractStatus = 'UPCOMING' | 'ACTIVE' | 'EXPIRED' | 'TERMINATED';

export interface AgencyContract {
  id: number;
  contractNumber: string;
  startsOn: string;
  endsOn: string | null;
  terminatedOn: string | null;
  terminatedBy: string | null;
  terminationReason: string | null;
  status: AgencyContractStatus;
}

export interface AgentRef {
  id: number;
  code: string;
  name: string;
}

export interface RetailAgent {
  id: number;
  code: string;
  name: string;
  managingCustodianId: number;
  hasActiveContract: boolean;
  contracts: AgencyContract[];
}

export interface RetailAgentQuery {
  page?: number;
  pageSize?: number;
  search?: string;
  managingCustodianId?: number;
  hasActiveContract?: boolean;
  includeUnitsBelow?: boolean;
}

export interface AgencyContractInput {
  contractNumber: string;
  startsOn: string;
  endsOn: string | null;
}

export interface UpdateRetailAgentRequest {
  name: string;
  managingCustodianId: number;
}

export interface RegisterRetailAgentRequest extends UpdateRetailAgentRequest {
  code: string;
  contract: AgencyContractInput | null;
}

export interface TerminateAgencyContractRequest {
  terminatedOn: string;
  reason: string;
}

export interface UsageReportQuery {
  custodianId: number;
  from: string;
  to: string;
}

export interface UsageReportRow {
  custodianId: number;
  templateId: number;
  opening: number;
  received: number;
  recalledFromBelow: number;
  allocatedDown: number;
  returnedUp: number;
  issued: number;
  closing: number;
}

export interface UsageReport extends UsageReportQuery {
  rows: UsageReportRow[];
}
