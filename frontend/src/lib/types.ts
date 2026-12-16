export interface ApiError {
  field: string;
  code: string;
  message: string;
}

export interface ApiResponse<T> {
  statusCode: number;
  message: string;
  data: T | null;
  errors: ApiError[] | null;
  success: boolean;
}

/** One page of a server-paged list. Mirrors IPagedList<T> on the server. */
export interface PagedList<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  hasPreviousPage: boolean;
  hasNextPage: boolean;
}

export type OwnershipScope = 'HQ_SHARED' | 'BRANCH_LOCKED';
export type TrackingMode = 'SERIALIZED' | 'QUANTITY';
export type ContentMode = 'WITH_CONTENT' | 'BLANK';
export type TemplateStatus = 'ACTIVE' | 'RETIRED';
export type TemplateImageKind = 'FRONT' | 'BACK' | 'PLY' | 'SPECIMEN';
export type AllocationStatus = 'PENDING_CONFIRMATION' | 'CONFIRMED';
export type HoldingStatus = 'AVAILABLE' | 'IN_TRANSIT';

export interface CertificateTemplateDetail {
  templateId: number;
  trackingMode: TrackingMode;
  serialSchemaId: number | null;
  plyCount: number;
  contentMode: ContentMode;
}

export interface PublicationTemplateImage {
  id: number;
  templateId: number;
  kind: TemplateImageKind;
  plyNumber: number | null;
  caption: string | null;
  fileName: string;
  contentType: string;
  byteSize: number;
  sha256Hash: string;
  sortOrder: number;
  uploadedAt: string;
}

export interface PublicationTemplate {
  id: number;
  code: string;
  version: number;
  name: string;
  itemKind: 'CERTIFICATE' | 'PUBLICATION';
  lineOfBusiness: string | null;
  insuredObject: string | null;
  insuranceProductRef: number | null;
  promulgationDecision: string | null;
  approvedAt: string | null; // YYYY-MM-DD
  approvedBy: string | null;
  status: TemplateStatus;
  ownershipScope: OwnershipScope;
  ownerUnitId: number | null;
  replacesTemplateId: number | null;
  distributionUnitId: number;
  managementUnitId: number;
  certificateDetail: CertificateTemplateDetail | null;
  images?: PublicationTemplateImage[];
}

export type TemplateSortKey = 'id' | 'code' | 'name' | 'status';

/** Query of the template management list; a filter left out is not applied. */
export interface CertificateTemplateQuery {
  page: number;
  pageSize: number;
  sort: TemplateSortKey;
  desc: boolean;
  search?: string;
  lineOfBusiness?: string;
  trackingMode?: string;
  ownershipScope?: string;
  status?: string;
}

export interface CreateCertificateTemplateRequest {
  code: string;
  version: number;
  name: string;
  promulgationDecision: string;
  approvedAt: string; // YYYY-MM-DD
  ownershipScope: OwnershipScope;
  distributionUnitId: number;
  managementUnitId: number;
  trackingMode: TrackingMode;
  plyCount: number;
  contentMode: ContentMode;
  serialSchemaId?: number | null;
  ownerUnitId?: number | null;
  approvedBy?: string | null;
  replacesTemplateId?: number | null;
  lineOfBusiness?: string | null;
  insuredObject?: string | null;
  insuranceProductRef?: number | null;
}

export interface PrintBatch {
  id: number;
  templateId: number | null;
  printerId: number;
  printedOn: string; // YYYY-MM-DD
  quantity: number;
  quantityUnitId: number;
  unitCost: number;
  currency: string; // 3-char ISO, e.g. "VND"
  serialFrom: string | null;
  serialTo: string | null;
  status: string; // "COMPLETED"
}

export interface WritePrintBatchRequest {
  printerId: number;
  printedOn: string; // YYYY-MM-DD
  quantity: number;
  quantityUnitId: number;
  unitCost: number;
  currency: string;
  templateId?: number | null;
  serialFrom?: string | null;
  serialTo?: string | null;
}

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
