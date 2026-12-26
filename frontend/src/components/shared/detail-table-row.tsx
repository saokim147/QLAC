import type { ComponentProps, KeyboardEvent, MouseEvent } from 'react';
import { TableRow } from '@/components/ui/table';
import { cn } from '@/utils/cn';

interface DetailTableRowProps extends ComponentProps<typeof TableRow> {
  onOpenDetail: () => void;
}

export function DetailTableRow({ onOpenDetail, className, ...props }: DetailTableRowProps) {
  const handleDoubleClick = (event: MouseEvent<HTMLTableRowElement>) => {
    if (event.target instanceof Element && event.target.closest('button, a')) return;
    window.getSelection()?.removeAllRanges();
    onOpenDetail();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTableRowElement>) => {
    if (event.key !== 'Enter' || event.target !== event.currentTarget) return;
    event.preventDefault();
    onOpenDetail();
  };

  return (
    <TableRow
      tabIndex={0}
      className={cn(
        'cursor-pointer outline-none focus-visible:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
        className,
      )}
      onDoubleClick={handleDoubleClick}
      onKeyDown={handleKeyDown}
      {...props}
    />
  );
}
