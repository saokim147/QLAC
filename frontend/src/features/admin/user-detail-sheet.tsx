import type { ReactNode } from 'react';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { StatusBadge } from '@/components/shared/status-badge';
import { Badge } from '@/components/ui/badge';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { useTranslate } from '@/i18n/translate';
import { useRoles, useUser } from '@/hooks/admin';
import { getCustodianShortLabel } from '@/reference-data';
import { PERMISSIONS } from '@/types/permissions';
import { PERMISSION_LABELS } from './permission-labels';
import { UserCustodianEditor } from './user-custodian-editor';
import { describeUnits, formatFullName, getAssignedCustodianId, NO_ROLE_LABEL, getRoleLabel } from './user-labels';
import { UserRoleEditor } from './user-role-editor';
import { formatDateTime } from '@/utils/format';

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

export function UserDetailSheet({ userId, onOpenChange }: UserDetailSheetProps) {
  const tr = useTranslate();
  const { data: user, error, isPending } = useUser(userId);
  const { data: roles, error: rolesError } = useRoles(userId !== null);

  return (
    <Sheet open={userId !== null} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col overflow-y-auto sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>{user ? tr('Người dùng {username}', {
            username: user.username,
          }) : tr('Chi tiết người dùng')}</SheetTitle>
        </SheetHeader>

        <div className="flex flex-col gap-4 px-4 pb-4">
          <ApiErrorBanner error={error ?? rolesError} />
          {isPending && userId !== null ? (
            <div className="flex flex-col gap-2">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          ) : user ? (
            <>
              <dl data-testid="user-detail">
                <Row label={tr('Tên đăng nhập')}>
                  <span className="font-medium">{user.username}</span>
                </Row>
                <Row label={tr('Họ tên')}>{formatFullName(user)}</Row>
                <Row label="Email">
                  {user.email ?? '—'}{' '}
                  {user.email ? (
                    <StatusBadge status={user.emailVerified ? 'EMAIL_VERIFIED' : 'EMAIL_UNVERIFIED'}>
                      {user.emailVerified ? tr('Đã xác minh') : tr('Chưa xác minh')}
                    </StatusBadge>
                  ) : null}
                </Row>
                <Row label={tr('Trạng thái')}>
                  <StatusBadge status={user.enabled ? 'ENABLED' : 'LOCKED'}>
                    {user.enabled ? tr('Đang hoạt động') : tr('Đã khóa')}
                  </StatusBadge>
                </Row>
                <Row label={tr('Vai trò')}>
                  {user.roles.length > 0 ? (
                    <span className="flex flex-wrap gap-1">
                      {user.roles.map((role) => (
                        <Badge key={role} variant={role === 'admin' ? 'default' : 'outline'}>
                          {getRoleLabel(role, roles)}
                        </Badge>
                      ))}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">{tr(NO_ROLE_LABEL)}</span>
                  )}
                </Row>
                <Row label={tr('Kích hoạt nghiệp vụ')}>
                  <StatusBadge status={user.isOnboarded ? 'ONBOARDED' : 'NOT_ONBOARDED'}>
                    {user.isOnboarded ? tr('Đã phân quyền') : tr('Chưa phân quyền')}
                  </StatusBadge>
                </Row>
                <Row label={tr('Đơn vị')}>{getCustodianShortLabel(getAssignedCustodianId(user))}</Row>
                <Row label={tr('Kho được xem')}>{describeUnits(user.isOnboarded ? user.viewableCustodianIds : [])}</Row>
                <Row label={tr('Quyền')}>
                  {PERMISSIONS.filter((permission) => user.isOnboarded && user.permissions[permission]).map((permission) => (
                    <div key={permission}>
                      {tr(PERMISSION_LABELS[permission])}: {describeUnits(user.permissions[permission] ?? [])}
                    </div>
                  ))}
                </Row>
                <Row label={tr('Yêu cầu cần thực hiện')}>
                  {user.requiredActions.length > 0 ? user.requiredActions.join(', ') : '—'}
                </Row>
                <Row label={tr('Ngày tạo')}>
                  {formatDateTime(user.createdAt)}
                </Row>
                <Row label={tr('Mã Keycloak')}>
                  <span className="font-mono text-xs">{user.id}</span>
                </Row>
              </dl>
              <UserCustodianEditor key={`unit-${user.id}`} user={user} />
              {roles ? <UserRoleEditor key={user.id} user={user} roles={roles} /> : null}
            </>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
