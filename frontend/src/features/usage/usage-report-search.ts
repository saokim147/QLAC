import { z } from 'zod';
import type { UsageReportQuery } from '@/types/custody';

const isoDate = z.string().date().optional().catch(undefined);

const usageReportSearchSchema = z.object({
  custodianId: z.number().int().positive().optional().catch(undefined),
  from: isoDate,
  to: isoDate,
});

export type UsageReportSearch = z.infer<typeof usageReportSearchSchema>;

export function parseUsageReportSearch(search: Record<string, unknown>): UsageReportSearch {
  return usageReportSearchSchema.parse(search);
}

export function toUsageReportQuery(
  search: UsageReportSearch,
  activeCustodianId: number,
  today: string,
): UsageReportQuery {
  const to = search.to ?? today;
  return {
    custodianId: search.custodianId ?? activeCustodianId,
    from: search.from ?? `${to.slice(0, 7)}-01`,
    to,
  };
}
