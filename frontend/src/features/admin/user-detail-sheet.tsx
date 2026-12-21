import type { ReactNode } from 'react';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { Badge } from '@/components/ui/badge';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { useUser } from '@/hooks/admin';
import { getCustodianShortLabel } from '@/reference-data';
import { formatFullName, NO_ROLE_LABEL, ROLE_LABELS } from './user-labels';
import { UserRoleEditor } from './user-role-editor';

interface UserDetailSheetProps {
  userId: string | null;
  onOpenChange: (open: boolean) => void;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-3 gap-3 border-b py-2 text-sm last:border-b-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="col-span-2 break-words">{children}</dd>
    </div>
  );
}

/** One Keycloak user as the API sees it, with the business-role editor. */
export function UserDetailSheet({ userId, onOpenChange }: UserDetailSheetProps) {
  const { data: user, error, isPending } = useUser(userId);

  return (
    <Sheet open={userId !== null} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col overflow-y-auto sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>{user ? `Người dùng ${user.username}` : 'Chi tiết người dùng'}</SheetTitle>
          <SheetDescription>
            Thông tin tài khoản trên Keycloak, vai trò và phạm vi đơn vị được phân quyền.
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-col gap-4 px-4 pb-4">
          <ApiErrorBanner error={error} />
          {isPending && userId !== null ? (
            <div className="flex flex-col gap-2">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          ) : user ? (
            <>
              <dl data-testid="user-detail">
                <Row label="Tên đăng nhập">
                  <span className="font-medium">{user.username}</span>
                </Row>
                <Row label="Họ tên">{formatFullName(user)}</Row>
                <Row label="Email">
                  {user.email ?? '—'}{' '}
                  {user.email ? (
                    <Badge variant={user.emailVerified ? 'secondary' : 'outline'}>
                      {user.emailVerified ? 'Đã xác minh' : 'Chưa xác minh'}
                    </Badge>
                  ) : null}
                </Row>
                <Row label="Trạng thái">
                  <Badge variant={user.enabled ? 'secondary' : 'destructive'}>
                    {user.enabled ? 'Đang hoạt động' : 'Đã khóa'}
                  </Badge>
                </Row>
                <Row label="Vai trò">
                  {user.roles.length > 0 ? (
                    <span className="flex flex-wrap gap-1">
                      {user.roles.map((role) => (
                        <Badge key={role} variant={role === 'admin' ? 'default' : 'outline'}>
                          {ROLE_LABELS[role] ?? role}
                        </Badge>
                      ))}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">{NO_ROLE_LABEL}</span>
                  )}
                </Row>
                <Row label="Kích hoạt nghiệp vụ">
                  <Badge variant={user.isOnboarded ? 'secondary' : 'destructive'}>
                    {user.isOnboarded ? 'Đã phân quyền' : 'Chưa phân quyền'}
                  </Badge>
                </Row>
                <Row label="Đơn vị chính">{getCustodianShortLabel(user.primaryCustodianId)}</Row>
                <Row label="Đơn vị được phép">
                  {user.roles.includes('admin') ? (
                    <span>Tất cả đơn vị (quản trị)</span>
                  ) : user.allowedCustodianIds.length > 0 ? (
                    <span className="flex flex-wrap gap-1">
                      {user.allowedCustodianIds.map((id) => (
                        <Badge key={id} variant="outline">
                          {getCustodianShortLabel(id)}
                        </Badge>
                      ))}
                    </span>
                  ) : (
                    '—'
                  )}
                </Row>
                <Row label="Yêu cầu cần thực hiện">
                  {user.requiredActions.length > 0 ? user.requiredActions.join(', ') : '—'}
                </Row>
                <Row label="Ngày tạo">
                  {user.createdAt ? new Date(user.createdAt).toLocaleString('vi-VN') : '—'}
                </Row>
                <Row label="Mã Keycloak">
                  <span className="font-mono text-xs">{user.id}</span>
                </Row>
              </dl>
              <UserRoleEditor key={user.id} user={user} />
            </>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
