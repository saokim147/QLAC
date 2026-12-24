import type { PagedList } from '@/types/api';

export type OwnershipScope = 'HQ_SHARED' | 'BRANCH_LOCKED';
export type TrackingMode = 'SERIALIZED' | 'QUANTITY';
export type ContentMode = 'WITH_CONTENT' | 'BLANK';
export type TemplateStatus = 'ACTIVE' | 'RETIRED';
export type TemplateImageKind = 'FRONT' | 'BACK' | 'PLY' | 'SPECIMEN';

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

export interface PrintBatchQuery {
  page: number;
  pageSize: number;
  templateId?: number;
  printerId?: number;
  printedFrom?: string;
  printedTo?: string;
}

export interface PrintBatchPage extends PagedList<PrintBatch> {
  totalCost: number;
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
