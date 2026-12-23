import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { getStatusTone, type Status } from '@/utils/status-tone';

interface StatusBadgeProps {
  /** Known statuses autocomplete; any other server value is shown in grey. */
  status: Status | (string & {});
  /** The label; defaults to the status itself. */
  children?: ReactNode;
}

export function StatusBadge({ status, children }: StatusBadgeProps) {
  return <Badge className={getStatusTone(status)}>{children ?? status}</Badge>;
}
