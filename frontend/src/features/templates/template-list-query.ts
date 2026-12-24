import type { CertificateTemplateQuery, TemplateSortKey } from '@/types/catalog';

export const ALL = 'ALL';

export interface TemplateListFilters {
  search: string;
  lineOfBusiness: string;
  trackingMode: string;
  ownershipScope: string;
  status: string;
}

export const NO_TEMPLATE_FILTERS: TemplateListFilters = {
  search: '',
  lineOfBusiness: '',
  trackingMode: ALL,
  ownershipScope: ALL,
  status: ALL,
};

/** "ALL" and blank filters are left out so the server applies no filter for them. */
export function toTemplateQuery(
  filters: TemplateListFilters,
  sort: TemplateSortKey,
  desc: boolean,
  page: number,
  pageSize: number,
): CertificateTemplateQuery {
  return {
    page,
    pageSize,
    sort,
    desc,
    search: filters.search.trim() || undefined,
    lineOfBusiness: filters.lineOfBusiness.trim() || undefined,
    trackingMode: filters.trackingMode === ALL ? undefined : filters.trackingMode,
    ownershipScope: filters.ownershipScope === ALL ? undefined : filters.ownershipScope,
    status: filters.status === ALL ? undefined : filters.status,
  };
}

export function sameTemplateFilters(a: TemplateListFilters, b: TemplateListFilters): boolean {
  return (Object.keys(a) as (keyof TemplateListFilters)[]).every((key) => a[key] === b[key]);
}
