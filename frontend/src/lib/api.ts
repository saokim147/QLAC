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

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (
    init?.body !== undefined &&
    !(init.body instanceof FormData) &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(path, {
    ...init,
    headers,
  });

  if (response.status === 204) {
    return undefined as T;
  }

  let payload: ApiResponse<T> | null = null;
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json') || contentType.includes('+json')) {
    try {
      payload = (await response.json()) as ApiResponse<T>;
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const record: Record<string, unknown> | null =
      payload && typeof payload === 'object' ? (payload as unknown as Record<string, unknown>) : null;
    const message =
      (typeof record?.message === 'string' && record.message) ||
      (typeof record?.detail === 'string' && record.detail) ||
      (typeof record?.title === 'string' && record.title) ||
      `Yêu cầu thất bại (HTTP ${response.status}).`;
    const errors = Array.isArray(payload?.errors) ? payload.errors : [];
    throw new ApiClientError(response.status, message, errors);
  }

  if (payload && typeof payload === 'object' && 'data' in payload) {
    return payload.data as T;
  }

  return undefined as T;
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

const API_BASE = '/api/v1';

export const api = {
  // Catalog: Certificate Templates
  /** One page of the template management list, filtered and sorted by the server. */
  listCertificateTemplates: (query: CertificateTemplateQuery) => {
    const params = new URLSearchParams({
      page: String(query.page),
      pageSize: String(query.pageSize),
      sort: query.sort,
      desc: String(query.desc),
    });
    if (query.search) params.set('search', query.search);
    if (query.lineOfBusiness) params.set('lineOfBusiness', query.lineOfBusiness);
    if (query.trackingMode) params.set('trackingMode', query.trackingMode);
    if (query.ownershipScope) params.set('ownershipScope', query.ownershipScope);
    if (query.status) params.set('status', query.status);
    return request<PagedList<PublicationTemplate>>(
      `${API_BASE}/catalog/certificate-templates?${params}`,
    );
  },

  /** Every template, retired ones included: for dropdowns and for naming rows of other lists. */
  listAllCertificateTemplates: () =>
    request<PublicationTemplate[]>(`${API_BASE}/catalog/certificate-templates/all`),

  getCertificateTemplate: (id: number) =>
    request<PublicationTemplate>(`${API_BASE}/catalog/certificate-templates/${id}`),

  createCertificateTemplate: (payload: CreateCertificateTemplateRequest) =>
    request<number>(`${API_BASE}/catalog/certificate-templates`, {
      method: 'POST',
      body: JSON.stringify(sanitizeTemplatePayload(payload)),
    }),

  updateCertificateTemplate: (id: number, payload: CreateCertificateTemplateRequest) =>
    request<void>(`${API_BASE}/catalog/certificate-templates/${id}`, {
      method: 'PUT',
      body: JSON.stringify(sanitizeTemplatePayload(payload)),
    }),

  retireCertificateTemplate: (id: number) =>
    request<void>(`${API_BASE}/catalog/certificate-templates/${id}`, {
      method: 'DELETE',
    }),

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
    return request<PublicationTemplateImage>(
      `${API_BASE}/catalog/certificate-templates/${templateId}/images`,
      {
        method: 'POST',
        body: formData,
      },
    );
  },

  deleteCertificateTemplateImage: (templateId: number, imageId: number) =>
    request<void>(`${API_BASE}/catalog/certificate-templates/${templateId}/images/${imageId}`, {
      method: 'DELETE',
    }),

  // Catalog: Print Batches
  listPrintBatches: () => request<PrintBatch[]>(`${API_BASE}/catalog/print-batches`),

  getPrintBatch: (id: number) => request<PrintBatch>(`${API_BASE}/catalog/print-batches/${id}`),

  createPrintBatch: (payload: WritePrintBatchRequest) =>
    request<number>(`${API_BASE}/catalog/print-batches`, {
      method: 'POST',
      body: JSON.stringify(sanitizePrintBatchPayload(payload)),
    }),

  updatePrintBatch: (id: number, payload: WritePrintBatchRequest) =>
    request<void>(`${API_BASE}/catalog/print-batches/${id}`, {
      method: 'PUT',
      body: JSON.stringify(sanitizePrintBatchPayload(payload)),
    }),

  deletePrintBatch: (id: number) =>
    request<void>(`${API_BASE}/catalog/print-batches/${id}`, {
      method: 'DELETE',
    }),

  // Custody: Stock Receipts
  listStockReceipts: () => request<StockReceipt[]>(`${API_BASE}/custody/stock-receipts`),

  getStockReceipt: (id: number) => request<StockReceipt>(`${API_BASE}/custody/stock-receipts/${id}`),

  recordStockReceipt: (payload: RecordStockReceiptRequest) =>
    request<number>(`${API_BASE}/custody/stock-receipts`, {
      method: 'POST',
      body: JSON.stringify(sanitizeStockReceiptPayload(payload)),
    }),

  // Custody: Allocations
  listAllocations: (filter?: AllocationQueryFilter) => {
    const params = new URLSearchParams();
    if (filter?.fromCustodianId != null) {
      params.set('fromCustodianId', String(filter.fromCustodianId));
    }
    if (filter?.toCustodianId != null) {
      params.set('toCustodianId', String(filter.toCustodianId));
    }
    if (filter?.status) {
      params.set('status', filter.status);
    }
    const qs = params.toString();
    return request<Allocation[]>(`${API_BASE}/custody/allocations${qs ? `?${qs}` : ''}`);
  },

  getAllocation: (id: number) => request<Allocation>(`${API_BASE}/custody/allocations/${id}`),

  createAllocation: (payload: CreateAllocationRequest) =>
    request<number>(`${API_BASE}/custody/allocations`, {
      method: 'POST',
      body: JSON.stringify(sanitizeAllocationPayload(payload)),
    }),

  confirmAllocation: (id: number, payload: ConfirmAllocationReceiptRequest) =>
    request<void>(`${API_BASE}/custody/allocations/${id}/confirm`, {
      method: 'POST',
      body: JSON.stringify({
        confirmedByCustodianId: payload.confirmedByCustodianId,
        confirmedBy: payload.confirmedBy.trim(),
      }),
    }),

  // Custody: Custodian Stock
  getCustodianStock: (custodianId: number) =>
    request<CustodianStock>(`${API_BASE}/custody/custodians/${custodianId}/stock`),
};
