import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createCertificateTemplate,
  createPrintBatch,
  createPrinter,
  deleteCertificateTemplateImage,
  deletePrintBatch,
  listAllCertificateTemplates,
  listAllPrintBatches,
  listAllPrinters,
  listCertificateTemplates,
  listPrintBatches,
  listPrinters,
  retireCertificateTemplate,
  retirePrinter,
  updateCertificateTemplate,
  updatePrintBatch,
  updatePrinter,
  uploadCertificateTemplateImage,
} from '@/api/catalog';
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
  TemplateImageKind,
  WritePrintBatchRequest,
  WritePrinterRequest,
} from '@/types/catalog';

export const catalogKeys = {
  templates: ['catalog', 'templates'] as const,
  templatePage: (query: CertificateTemplateQuery) => ['catalog', 'templates', 'page', query] as const,
  allTemplates: ['catalog', 'templates', 'all'] as const,
  printBatches: ['catalog', 'print-batches'] as const,
  printBatchPage: (query: PrintBatchQuery) => ['catalog', 'print-batches', 'page', query] as const,
  allPrintBatches: ['catalog', 'print-batches', 'all'] as const,
  printers: ['catalog', 'printers'] as const,
  printerPage: (query: PrinterQuery) => ['catalog', 'printers', 'page', query] as const,
  allPrinters: ['catalog', 'printers', 'all'] as const,
};

export function useCertificateTemplatesPage(query: CertificateTemplateQuery) {
  return useQuery<PagedList<PublicationTemplate>>({
    queryKey: catalogKeys.templatePage(query),
    queryFn: () => listCertificateTemplates(query),
  });
}

export function useAllCertificateTemplates() {
  return useQuery<PublicationTemplate[]>({
    queryKey: catalogKeys.allTemplates,
    queryFn: listAllCertificateTemplates,
  });
}

export function usePrintBatchesPage(query: PrintBatchQuery) {
  return useQuery<PrintBatchPage>({
    queryKey: catalogKeys.printBatchPage(query),
    queryFn: () => listPrintBatches(query),
    placeholderData: keepPreviousData,
  });
}

export function useAllPrintBatches(enabled = true) {
  return useQuery<PrintBatch[]>({
    queryKey: catalogKeys.allPrintBatches,
    queryFn: listAllPrintBatches,
    enabled,
  });
}

export function usePrintersPage(query: PrinterQuery) {
  return useQuery<PagedList<Printer>>({
    queryKey: catalogKeys.printerPage(query),
    queryFn: () => listPrinters(query),
  });
}

export function useAllPrinters() {
  return useQuery<Printer[]>({
    queryKey: catalogKeys.allPrinters,
    queryFn: listAllPrinters,
  });
}

export function useCreateCertificateTemplate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateCertificateTemplateRequest) => createCertificateTemplate(payload),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: catalogKeys.templates }),
  });
}

export function useUpdateCertificateTemplate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: CreateCertificateTemplateRequest }) =>
      updateCertificateTemplate(id, payload),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: catalogKeys.templates }),
  });
}

export function useRetireCertificateTemplate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => retireCertificateTemplate(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: catalogKeys.templates }),
  });
}

export function useUploadCertificateTemplateImage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      templateId,
      input,
    }: {
      templateId: number;
      input: {
        file: File;
        kind: TemplateImageKind;
        plyNumber?: number | null;
        caption?: string | null;
      };
    }) => uploadCertificateTemplateImage(templateId, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: catalogKeys.templates }),
  });
}

export function useDeleteCertificateTemplateImage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ templateId, imageId }: { templateId: number; imageId: number }) =>
      deleteCertificateTemplateImage(templateId, imageId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: catalogKeys.templates }),
  });
}

export function useCreatePrintBatch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: WritePrintBatchRequest) => createPrintBatch(payload),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: catalogKeys.printBatches }),
  });
}

export function useUpdatePrintBatch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: WritePrintBatchRequest }) =>
      updatePrintBatch(id, payload),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: catalogKeys.printBatches }),
  });
}

export function useDeletePrintBatch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deletePrintBatch(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: catalogKeys.printBatches }),
  });
}

export function useCreatePrinter() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: WritePrinterRequest) => createPrinter(payload),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: catalogKeys.printers }),
  });
}

export function useUpdatePrinter() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: WritePrinterRequest }) =>
      updatePrinter(id, payload),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: catalogKeys.printers }),
  });
}

export function useRetirePrinter() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => retirePrinter(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: catalogKeys.printers }),
  });
}
