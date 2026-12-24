import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createCertificateTemplate,
  createPrintBatch,
  deleteCertificateTemplateImage,
  deletePrintBatch,
  listAllCertificateTemplates,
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
  PublicationTemplate,
  TemplateImageKind,
  WritePrintBatchRequest,
} from '@/types/catalog';

export const catalogKeys = {
  templates: ['catalog', 'templates'] as const,
  templatePage: (query: CertificateTemplateQuery) => ['catalog', 'templates', 'page', query] as const,
  allTemplates: ['catalog', 'templates', 'all'] as const,
  printBatches: ['catalog', 'print-batches'] as const,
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

export function usePrintBatches() {
  return useQuery<PrintBatch[]>({
    queryKey: catalogKeys.printBatches,
    queryFn: listPrintBatches,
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
