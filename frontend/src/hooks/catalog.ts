import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createCertificateTemplate,
  createPrintBatch,
  deleteCertificateTemplateImage,
  deletePrintBatch,
  listAllCertificateTemplates,
  listAllPrintBatches,
  listCertificateTemplates,
  listPrintBatches,
  retireCertificateTemplate,
  updateCertificateTemplate,
  updatePrintBatch,
  uploadCertificateTemplateImage,
} from '@/api/catalog';
import type { PagedList } from '@/types/api';
import type {
  CertificateTemplateQuery,
  CreateCertificateTemplateRequest,
  PrintBatch,
  PrintBatchPage,
  PrintBatchQuery,
  PublicationTemplate,
  TemplateImageKind,
  WritePrintBatchRequest,
} from '@/types/catalog';

/** Cache keys of the Catalog module; invalidating a prefix refreshes every variant below it. */
export const catalogKeys = {
  templates: ['catalog', 'templates'] as const,
  templatePage: (query: CertificateTemplateQuery) => ['catalog', 'templates', 'page', query] as const,
  allTemplates: ['catalog', 'templates', 'all'] as const,
  printBatches: ['catalog', 'print-batches'] as const,
  printBatchPage: (query: PrintBatchQuery) => ['catalog', 'print-batches', 'page', query] as const,
  allPrintBatches: ['catalog', 'print-batches', 'all'] as const,
};

/** One page of the template management list; the query key carries every filter. */
export function useCertificateTemplatesPage(query: CertificateTemplateQuery) {
  return useQuery<PagedList<PublicationTemplate>>({
    queryKey: catalogKeys.templatePage(query),
    queryFn: () => listCertificateTemplates(query),
  });
}

/** Every template, retired ones included: one shared cache entry for all dropdown consumers. */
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

export function useAllPrintBatches() {
  return useQuery<PrintBatch[]>({
    queryKey: catalogKeys.allPrintBatches,
    queryFn: listAllPrintBatches,
  });
}

// Mutations — every write refreshes the lists that show its results.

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
