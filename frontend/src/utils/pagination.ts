export const MAX_PAGE_SIZE = 100;
export const DEFAULT_PAGE_SIZE = 20;
export const PAGE_SIZES = [10, 20, 50, MAX_PAGE_SIZE] as const;

export type PageNumber = number | 'ellipsis';

/**
 * Page numbers for a pager: the pages around `current`, with the first and last page always shown and
 * an 'ellipsis' wherever pages are skipped.
 */
export function buildPageNumbers(current: number, totalPages: number, span = 5): PageNumber[] {
  if (totalPages <= span) return range(1, totalPages);

  const first = Math.min(Math.max(current - Math.floor(span / 2), 2), totalPages - span + 1);
  const last = first + span - 1;
  return [
    1,
    ...(first > 2 ? (['ellipsis'] as PageNumber[]) : []),
    ...range(first, last),
    ...(last < totalPages - 1 ? (['ellipsis'] as PageNumber[]) : []),
    ...(last < totalPages ? [totalPages] : []),
  ];
}

function range(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}
