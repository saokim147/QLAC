import { z } from 'zod';
import type { PrintBatchQuery } from '@/types/catalog';
import { DEFAULT_PAGE_SIZE, PAGE_SIZES } from '@/utils/pagination';

const positiveInt = z.number().int().positive().optional().catch(undefined);
const isoDate = z.string().date().optional().catch(undefined);

const batchListSearchSchema = z.object({
  page: positiveInt,
  pageSize: z
    .number()
    .refine((size) => PAGE_SIZES.some((allowed) => allowed === size))
    .optional()
    .catch(undefined),
  templateId: positiveInt,
  printerId: positiveInt,
  printedFrom: isoDate,
  printedTo: isoDate,
});

export type BatchListSearch = z.infer<typeof batchListSearchSchema>;

export function parseBatchListSearch(search: Record<string, unknown>): BatchListSearch {
  return batchListSearchSchema.parse(search);
}

export function toBatchQuery(search: BatchListSearch): PrintBatchQuery {
  return {
    ...search,
    page: search.page ?? 1,
    pageSize: search.pageSize ?? DEFAULT_PAGE_SIZE,
  };
}
