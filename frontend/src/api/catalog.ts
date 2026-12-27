import { API_BASE, normalizeOptionalString, request } from '@/api/client';
import type { PagedList } from '@/types/api';
import type {
  CertificateTemplateQuery,
  CreateCertificateTemplateRequest,
  PrintBatch,
  PrintBatchPage,
  PrintBatchQuery,
  Printer,
  PrinterQuery,
  PublicationTemplate,
  PublicationTemplateImage,
  TemplateImageKind,
  WritePrintBatchRequest,
  WritePrinterRequest,
} from '@/types/catalog';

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

function sanitizePrinterPayload(input: WritePrinterRequest): WritePrinterRequest {
  return {
    name: input.name.trim(),
    taxCode: input.taxCode.trim(),
    address: normalizeOptionalString(input.address),
    businessLine: normalizeOptionalString(input.businessLine),
  };
}

export function listCertificateTemplates(query: CertificateTemplateQuery) {
  return request<PagedList<PublicationTemplate>>({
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
  });
}

export function listAllCertificateTemplates() {
  return request<PublicationTemplate[]>({ url: '/catalog/certificate-templates/all' });
}

export function getCertificateTemplate(id: number) {
  return request<PublicationTemplate>({ url: `/catalog/certificate-templates/${id}` });
}

export function createCertificateTemplate(payload: CreateCertificateTemplateRequest) {
  return request<number>({
    url: '/catalog/certificate-templates',
    method: 'POST',
    data: sanitizeTemplatePayload(payload),
  });
}

export function updateCertificateTemplate(id: number, payload: CreateCertificateTemplateRequest) {
  return request<void>({
    url: `/catalog/certificate-templates/${id}`,
    method: 'PUT',
    data: sanitizeTemplatePayload(payload),
  });
}

export function retireCertificateTemplate(id: number) {
  return request<void>({ url: `/catalog/certificate-templates/${id}`, method: 'DELETE' });
}

export function getTemplateImageContentUrl(templateId: number, imageId: number) {
  return `${API_BASE}/catalog/certificate-templates/${templateId}/images/${imageId}/content`;
}

export function uploadCertificateTemplateImage(
  templateId: number,
  input: {
    file: File;
    kind: TemplateImageKind;
    plyNumber?: number | null;
    caption?: string | null;
  },
) {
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
}

export function deleteCertificateTemplateImage(templateId: number, imageId: number) {
  return request<void>({
    url: `/catalog/certificate-templates/${templateId}/images/${imageId}`,
    method: 'DELETE',
  });
}

export function listPrintBatches(query: PrintBatchQuery) {
  return request<PrintBatchPage>({ url: '/catalog/print-batches', params: query });
}

export function listAllPrintBatches() {
  return request<PrintBatch[]>({ url: '/catalog/print-batches/all' });
}

export function getPrintBatch(id: number) {
  return request<PrintBatch>({ url: `/catalog/print-batches/${id}` });
}

export function createPrintBatch(payload: WritePrintBatchRequest) {
  return request<number>({
    url: '/catalog/print-batches',
    method: 'POST',
    data: sanitizePrintBatchPayload(payload),
  });
}

export function updatePrintBatch(id: number, payload: WritePrintBatchRequest) {
  return request<void>({
    url: `/catalog/print-batches/${id}`,
    method: 'PUT',
    data: sanitizePrintBatchPayload(payload),
  });
}

export function deletePrintBatch(id: number) {
  return request<void>({ url: `/catalog/print-batches/${id}`, method: 'DELETE' });
}

export function listPrinters(query: PrinterQuery) {
  return request<PagedList<Printer>>({
    url: '/catalog/printers',
    params: {
      page: query.page,
      pageSize: query.pageSize,
      sort: query.sort,
      desc: query.desc,
      search: query.search || undefined,
      status: query.status || undefined,
    },
  });
}

export function listAllPrinters() {
  return request<Printer[]>({ url: '/catalog/printers/all' });
}

export function getPrinter(id: number) {
  return request<Printer>({ url: `/catalog/printers/${id}` });
}

export function createPrinter(payload: WritePrinterRequest) {
  return request<number>({
    url: '/catalog/printers',
    method: 'POST',
    data: sanitizePrinterPayload(payload),
  });
}

export function updatePrinter(id: number, payload: WritePrinterRequest) {
  return request<void>({
    url: `/catalog/printers/${id}`,
    method: 'PUT',
    data: sanitizePrinterPayload(payload),
  });
}

export function retirePrinter(id: number) {
  return request<void>({ url: `/catalog/printers/${id}`, method: 'DELETE' });
}
