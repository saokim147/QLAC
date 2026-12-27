import type { ReactNode } from 'react';
import { ShieldAlert } from 'lucide-react';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { useIsAdmin } from '@/hooks/auth';
import { useTranslate } from '@/i18n/translate';

export function AdminOnly({ children }: { children: ReactNode }) {
  const tr = useTranslate();
  if (useIsAdmin()) return children;
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <ShieldAlert />
        </EmptyMedia>
        <EmptyTitle>{tr('Không có quyền truy cập')}</EmptyTitle>
        <EmptyDescription>{tr('Chỉ tài khoản quản trị hệ thống mới xem được trang này.')}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}
