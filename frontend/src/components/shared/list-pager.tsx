import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination';
import { useTranslate } from '@/i18n/translate';
import type { PagedList } from '@/types/api';
import { cn } from '@/utils/cn';
import { buildPageNumbers } from '@/utils/pagination';

interface ListPagerProps {
  result: Pick<PagedList<unknown>, 'page' | 'totalPages' | 'hasPreviousPage' | 'hasNextPage'>;
  onPageChange: (page: number) => void;
}

export function ListPager({ result, onPageChange }: ListPagerProps) {
  const tr = useTranslate();
  const { page, totalPages, hasPreviousPage, hasNextPage } = result;
  if (totalPages <= 1) return null;

  const goToPage = (next: number) => {
    if (next >= 1 && next <= totalPages) onPageChange(next);
  };

  return (
    <Pagination aria-label={tr('Chọn trang')}>
      <PaginationContent>
        <PaginationItem>
          <PaginationPrevious
            text={tr('Trước')}
            aria-label={tr('Trang trước')}
            className={cn(!hasPreviousPage && 'pointer-events-none opacity-50')}
            aria-disabled={!hasPreviousPage}
            onClick={() => goToPage(page - 1)}
          />
        </PaginationItem>
        {buildPageNumbers(page, totalPages).map((number, index) =>
          number === 'ellipsis' ? (
            <PaginationItem key={`ellipsis-${index}`}>
              <PaginationEllipsis />
            </PaginationItem>
          ) : (
            <PaginationItem key={number}>
              <PaginationLink isActive={number === page} onClick={() => goToPage(number)}>
                {number}
              </PaginationLink>
            </PaginationItem>
          ),
        )}
        <PaginationItem>
          <PaginationNext
            text={tr('Sau')}
            aria-label={tr('Trang sau')}
            className={cn(!hasNextPage && 'pointer-events-none opacity-50')}
            aria-disabled={!hasNextPage}
            onClick={() => goToPage(page + 1)}
          />
        </PaginationItem>
      </PaginationContent>
    </Pagination>
  );
}
