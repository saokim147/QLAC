import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { getStatusTone, type Status } from '@/utils/status-tone';

interface StatusBadgeProps {
  status: Status | (string & {});
  children?: ReactNode;
}

export function StatusBadge({ status, children }: StatusBadgeProps) {
  return <Badge className={getStatusTone(status)}>{children ?? status}</Badge>;
}
