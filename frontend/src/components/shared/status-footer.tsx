import type { ReactNode } from 'react';
import { Separator } from '@/components/ui/separator';

interface StatusFooterProps {
  left: ReactNode;
  right?: ReactNode;
}

export function StatusFooter({ left, right }: StatusFooterProps) {
  return (
    <div className="flex flex-col gap-2 pt-2">
      <Separator />
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <div>{left}</div>
        {right ? <div className="flex items-center gap-3">{right}</div> : null}
      </div>
    </div>
  );
}
