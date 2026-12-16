import axios, { AxiosError, type AxiosRequestConfig } from 'axios';
import type {
  Allocation,
  AllocationStatus,
  ApiError,
  ApiResponse,
  CertificateTemplateQuery,
  ConfirmAllocationReceiptRequest,
  CreateAllocationRequest,
  CreateCertificateTemplateRequest,
  CustodianStock,
  PagedList,
  PrintBatch,
  PublicationTemplate,
  PublicationTemplateImage,
  RecordStockReceiptRequest,
  StockReceipt,
  TemplateImageKind,
  WritePrintBatchRequest,
} from './types';

export class ApiClientError extends Error {
  readonly statusCode: number;
  readonly errors: ApiError[];
  readonly fieldErrors: Record<string, string>;

  constructor(statusCode: number, message: string, errors: ApiError[] = []) {
    super(message);
    this.name = 'ApiClientError';
    this.statusCode = statusCode;
    this.errors = errors;
    this.fieldErrors = buildFieldErrorMap(errors);
  }
}

/**
 * Strips PUT command wrapper prefixes ("Template.", "Batch.") and converts PascalCase
 * FluentValidation property names ("Lines[0].SerialFrom", "Code") to camelCase keys
 * ("lines[0].serialFrom", "code") so forms can highlight exact fields.
 */
export function normalizeErrorField(rawField: string): string {
  const stripped = rawField.replace(/^(Template|Batch)\./, '');
  return stripped
    .split('.')
    .map((segment) => {
      if (!segment) return segment;
      return segment.charAt(0).toLowerCase() + segment.slice(1);
    })
    .join('.');
}

export function buildFieldErrorMap(errors: readonly ApiError[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const err of errors) {
    if (!err.field) continue;
    const key = normalizeErrorField(err.field);
    if (!map[key]) {
      map[key] = err.message;
    }
  }
  return map;
}

/**
 * Normalizes blank strings to null so backend validators never see "" where null is required
 * (e.g., QUANTITY templates must send serialFrom/serialTo as null).
 */
export function normalizeOptionalString(value: string | null | undefined): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

const API_BASE = '/api/v1';

/**
 * Single configured Axios instance every API call goes through (service-layer entry point).
 *
 * Uses the fetch adapter: since axios >= 1.21 dispatchRequest force-sets
 * `Content-Type: application/x-www-form-urlencoded` on body-carrying requests without an
 * explicit content type, FormData uploads need the fetch adapter's boundary-less
 * multipart header stripping (see axios PR #11351) combined with an explicit
 * `multipart/form-data` header on the upload call below.
 */
export const httpClient = axios.create({
  baseURL: API_BASE,
  headers: { Accept: 'application/json' },
  adapter: 'fetch',
});

function toApiClientError(error: unknown): unknown {
  if (!(error instanceof AxiosError)) return error;

  const response = error.response;
  if (!response) {
    return new ApiClientError(0, 'Không thể kết nối tới máy chủ.');
  }

  const record: Record<string, unknown> | null =
    response.data && typeof response.data === 'object'
      ? (response.data as Record<string, unknown>)
      : null;
  const message =
    (typeof record?.message === 'string' && record.message) ||
    (typeof record?.detail === 'string' && record.detail) ||
    (typeof record?.title === 'string' && record.title) ||
    `Yêu cầu thất bại (HTTP ${response.status}).`;
  const errors = Array.isArray(record?.errors) ? (record.errors as ApiError[]) : [];
  return new ApiClientError(response.status, message, errors);
}

/** Sends the request, unwraps the ApiResponse envelope, and maps failures to ApiClientError. */
async function request<T>(config: AxiosRequestConfig): Promise<T> {
  try {
    const response = await httpClient.request<ApiResponse<T>>(config);

    if (response.status === 204) {
      return undefined as T;
    }

    const payload = response.data;
    if (payload && typeof payload === 'object' && 'data' in payload) {
      return payload.data as T;
    }

    return undefined as T;
  } catch (error) {
    throw toApiClientError(error);
  }
}

function sanitizeTemplatePayload(
  input: CreateCertificateTemplateRequest,
): CreateCertificateTemplateRequest {
  return {
    ...input,
    code: input.code.trim(),
    name: input.name.trim(),
    promulgationDecision: input.promulgationDecision.trim(),
    serialSchemaId: input.trackingMode === 'SERIALIZED' ? (input.serialSchemaId ?? null) : null,
    ownerUnitId: input.ownershipScope === 'BRANCH_LOCKED' ? (input.ownerUnitId ?? null) : null,
    approvedBy: normalizeOptionalString(input.approvedBy),
    replacesTemplateId: input.replacesTemplateId ?? null,
    lineOfBusiness: normalizeOptionalString(input.lineOfBusiness),
    insuredObject: normalizeOptionalString(input.insuredObject),
    insuranceProductRef: input.insuranceProductRef ?? null,
  };
}

function sanitizePrintBatchPayload(input: WritePrintBatchRequest): WritePrintBatchRequest {
  return {
    ...input,
    currency: input.currency.trim().toUpperCase(),
    templateId: input.templateId ?? null,
    serialFrom: normalizeOptionalString(input.serialFrom),
    serialTo: normalizeOptionalString(input.serialTo),
  };
}

function sanitizeStockReceiptPayload(
  input: RecordStockReceiptRequest,
): RecordStockReceiptRequest {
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

export interface AllocationQueryFilter {
  fromCustodianId?: number | null;
  toCustodianId?: number | null;
  status?: AllocationStatus | '' | null;
}

export const api = {
  // Catalog: Certificate Templates
  /** One page of the template management list, filtered and sorted by the server. */
  listCertificateTemplates: (query: CertificateTemplateQuery) =>
    request<PagedList<PublicationTemplate>>({
      url: '/catalog/certificate-templates',
      params: {
        page: query.page,
        pageSize: query.pageSize,
        sort: query.sort,
        desc: query.desc,
        search: query.search || undefined,
        lineOfBusiness: query.lineOfBusiness || undefined,
        trackingMode: query.trackingMode || undefined,
        ownershipScope: query.ownershipScope || undefined,
        status: query.status || undefined,
      },
    }),

  /** Every template, retired ones included: for dropdowns and for naming rows of other lists. */
  listAllCertificateTemplates: () =>
    request<PublicationTemplate[]>({ url: '/catalog/certificate-templates/all' }),

  getCertificateTemplate: (id: number) =>
    request<PublicationTemplate>({ url: `/catalog/certificate-templates/${id}` }),

  createCertificateTemplate: (payload: CreateCertificateTemplateRequest) =>
    request<number>({
      url: '/catalog/certificate-templates',
      method: 'POST',
      data: sanitizeTemplatePayload(payload),
    }),

  updateCertificateTemplate: (id: number, payload: CreateCertificateTemplateRequest) =>
    request<void>({
      url: `/catalog/certificate-templates/${id}`,
      method: 'PUT',
      data: sanitizeTemplatePayload(payload),
    }),

  retireCertificateTemplate: (id: number) =>
    request<void>({ url: `/catalog/certificate-templates/${id}`, method: 'DELETE' }),

  getTemplateImageContentUrl: (templateId: number, imageId: number) =>
    `${API_BASE}/catalog/certificate-templates/${templateId}/images/${imageId}/content`,

  uploadCertificateTemplateImage: (
    templateId: number,
    input: {
      file: File;
      kind: TemplateImageKind;
      plyNumber?: number | null;
      caption?: string | null;
    },
  ) => {
    const formData = new FormData();
    formData.set('file', input.file);
    formData.set('kind', input.kind);
    if (input.kind === 'PLY' && input.plyNumber != null) {
      formData.set('plyNumber', String(input.plyNumber));
    }
    const normalizedCaption = normalizeOptionalString(input.caption);
    if (normalizedCaption) {
      formData.set('caption', normalizedCaption);
    }
    return request<PublicationTemplateImage>({
      url: `/catalog/certificate-templates/${templateId}/images`,
      method: 'POST',
      data: formData,
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },

  deleteCertificateTemplateImage: (templateId: number, imageId: number) =>
    request<void>({
      url: `/catalog/certificate-templates/${templateId}/images/${imageId}`,
      method: 'DELETE',
    }),

  // Catalog: Print Batches
  listPrintBatches: () => request<PrintBatch[]>({ url: '/catalog/print-batches' }),

  getPrintBatch: (id: number) => request<PrintBatch>({ url: `/catalog/print-batches/${id}` }),

  createPrintBatch: (payload: WritePrintBatchRequest) =>
    request<number>({
      url: '/catalog/print-batches',
      method: 'POST',
      data: sanitizePrintBatchPayload(payload),
    }),

  updatePrintBatch: (id: number, payload: WritePrintBatchRequest) =>
    request<void>({
      url: `/catalog/print-batches/${id}`,
      method: 'PUT',
      data: sanitizePrintBatchPayload(payload),
    }),

  deletePrintBatch: (id: number) =>
    request<void>({ url: `/catalog/print-batches/${id}`, method: 'DELETE' }),

  // Custody: Stock Receipts
  listStockReceipts: () => request<StockReceipt[]>({ url: '/custody/stock-receipts' }),

  getStockReceipt: (id: number) => request<StockReceipt>({ url: `/custody/stock-receipts/${id}` }),

  recordStockReceipt: (payload: RecordStockReceiptRequest) =>
    request<number>({
      url: '/custody/stock-receipts',
      method: 'POST',
      data: sanitizeStockReceiptPayload(payload),
    }),

  // Custody: Allocations
  listAllocations: (filter?: AllocationQueryFilter) =>
    request<Allocation[]>({
      url: '/custody/allocations',
      params: {
        fromCustodianId: filter?.fromCustodianId ?? undefined,
        toCustodianId: filter?.toCustodianId ?? undefined,
        status: filter?.status || undefined,
      },
    }),

  getAllocation: (id: number) => request<Allocation>({ url: `/custody/allocations/${id}` }),

  createAllocation: (payload: CreateAllocationRequest) =>
    request<number>({
      url: '/custody/allocations',
      method: 'POST',
      data: sanitizeAllocationPayload(payload),
    }),

  confirmAllocation: (id: number, payload: ConfirmAllocationReceiptRequest) =>
    request<void>({
      url: `/custody/allocations/${id}/confirm`,
      method: 'POST',
      data: {
        confirmedByCustodianId: payload.confirmedByCustodianId,
        confirmedBy: payload.confirmedBy.trim(),
      },
    }),

  // Custody: Custodian Stock
  getCustodianStock: (custodianId: number) =>
    request<CustodianStock>({ url: `/custody/custodians/${custodianId}/stock` }),
};
