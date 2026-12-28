import { useEffect, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Clock, LogIn, LogOut, RefreshCw, ShieldAlert, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { buildLoginUrl, buildRegisterUrl } from '@/api/auth';
import { onUnauthorized } from '@/api/client';
import { StatusBadge } from '@/components/shared/status-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';
import { getRoleLabel, NO_CUSTODIAN_LABEL, NO_ROLE_LABEL } from '@/features/admin/user-labels';
import { useTranslate } from '@/i18n/translate';
import { AUTH_ME_QUERY_KEY, useCurrentUser, useLogout } from '@/hooks/auth';
import { getCustodianShortLabel } from '@/reference-data';
import { Trans } from '@/i18n/trans';
import { formatDateTime } from '@/utils/format';
import { LanguageSwitch } from '@/components/shared/language-switch';
import { ThemeSwitch } from '@/components/shared/theme-switch';

export function AuthGate({ children }: { children: ReactNode }) {
  const tr = useTranslate();
  const queryClient = useQueryClient();
  const { data: user, isLoading, isFetching, refetch } = useCurrentUser();
  const logout = useLogout();

  useEffect(() => {
    return onUnauthorized(() => {
      if (user?.isAuthenticated) {
        toast.error(tr('Phiên đã hết hạn. Hãy đăng nhập lại.'));
      }
      void queryClient.invalidateQueries({ queryKey: AUTH_ME_QUERY_KEY });
    });
  }, [queryClient, tr, user?.isAuthenticated]);

  useEffect(() => {
    if (!user?.isAuthenticated) return;

    const timers: number[] = [];
    const now = Date.now();

    if (user.accessTokenExpiresAt) {
      const accessExp = Date.parse(user.accessTokenExpiresAt);
      const refreshInMs = Math.max(5_000, accessExp - now - 45_000);
      if (Number.isFinite(accessExp) && refreshInMs < 24 * 60 * 60 * 1000) {
        timers.push(
          window.setTimeout(() => {
            void refetch();
          }, refreshInMs),
        );
      }
    }

    if (user.refreshTokenExpiresAt) {
      const refreshExp = Date.parse(user.refreshTokenExpiresAt);
      const expireInMs = Math.max(1_000, refreshExp - now + 1_000);
      if (Number.isFinite(refreshExp) && expireInMs < 24 * 60 * 60 * 1000) {
        timers.push(
          window.setTimeout(() => {
            void refetch();
          }, expireInMs),
        );
      }
    }

    return () => {
      for (const id of timers) {
        window.clearTimeout(id);
      }
    };
  }, [user?.isAuthenticated, user?.accessTokenExpiresAt, user?.refreshTokenExpiresAt, refetch]);

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-muted/30">
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <Spinner />
          <span>{tr('Đang kiểm tra phiên...')}</span>
        </div>
      </div>
    );
  }

  if (!user?.isAuthenticated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-muted/30 p-4">
        <div className="absolute top-4 right-4 flex items-center gap-2.5">
          <LanguageSwitch />
          <ThemeSwitch />
        </div>
        <Card className="w-full max-w-md shadow-sm" data-testid="auth-signin-card">
          <CardHeader className="space-y-2 text-center">
            <div className="mx-auto flex size-11 items-center justify-center rounded-xl bg-primary text-sm font-bold text-primary-foreground">
              QL
            </div>
            <CardTitle className="text-xl">{tr('QLAC — Quản lý Ấn chỉ Bảo hiểm')}</CardTitle>
            <CardDescription>
              {tr('Dùng tài khoản Bảo Minh của bạn.')}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <a
              href={buildLoginUrl('/')}
              data-testid="sso-login-link"
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
            >
              <LogIn className="size-4" />
              {tr('Đăng nhập (SSO)')}
            </a>
            <a
              href={buildRegisterUrl('/')}
              data-testid="sso-register-link"
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-input bg-background px-4 py-2 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground"
            >
              <UserPlus className="size-4" />
              {tr('Đăng ký tài khoản mới')}
            </a>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!user.isOnboarded) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-muted/30 p-4">
        <div className="absolute top-4 right-4 flex items-center gap-2.5">
          <LanguageSwitch />
          <ThemeSwitch />
        </div>
        <Card className="w-full max-w-lg shadow-sm" data-testid="auth-pending-onboarding-card">
          <CardHeader className="space-y-2">
            <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
              <ShieldAlert className="size-5" />
              <CardTitle className="text-lg">{tr('Tài khoản chưa được phân quyền')}</CardTitle>
            </div>
            <CardDescription>
              <Trans
                message="{account} chưa có đủ vai trò và đơn vị. Hãy liên hệ quản trị viên."
                values={{
                  account: <strong className="text-foreground">{user.username ?? user.email}</strong>,
                }}
              />
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="space-y-1.5 rounded-md border bg-muted/40 p-3">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">{tr('Tên đăng nhập')}</span>
                <span className="font-medium">{user.username ?? '—'}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Email</span>
                <span>{user.email ?? '—'}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">{tr('Vai trò')}</span>
                <span className="flex flex-wrap justify-end gap-1" data-testid="pending-onboarding-roles">
                  {user.roles.length > 0 ? (
                    user.roles.map((role) => (
                      <Badge key={role} variant="outline">
                        {getRoleLabel(role)}
                      </Badge>
                    ))
                  ) : (
                    <Badge variant="destructive">{tr(NO_ROLE_LABEL)}</Badge>
                  )}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">{tr('Đơn vị')}</span>
                <span className="flex flex-wrap justify-end gap-1" data-testid="pending-onboarding-custodian">
                  {user.allowedCustodianIds.length > 0 ? (
                    user.allowedCustodianIds.map((id) => (
                      <Badge key={id} variant="outline">
                        {getCustodianShortLabel(id)}
                      </Badge>
                    ))
                  ) : (
                    <Badge variant="destructive">{tr(NO_CUSTODIAN_LABEL)}</Badge>
                  )}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">{tr('Trạng thái')}</span>
                <StatusBadge status="NOT_ONBOARDED">{tr('Chờ phân quyền')}</StatusBadge>
              </div>
              <div className="flex items-center justify-between border-t pt-1 text-xs text-muted-foreground">
                <span className="flex items-center gap-1">
                  <Clock className="size-3.5" />
                  {tr('Phiên hết hạn')}
                </span>
                <span>{formatDateTime(user.refreshTokenExpiresAt)}</span>
              </div>
            </div>
          </CardContent>
          <CardFooter className="flex justify-between gap-2">
            <Button
              variant="outline"
              onClick={() => void refetch()}
              disabled={isFetching}
              data-testid="refresh-session-button"
            >
              <RefreshCw className="size-4" />
              {tr('Làm mới phiên')}
            </Button>
            <Button
              variant="destructive"
              onClick={() => logout.mutate()}
              disabled={logout.isPending}
              data-testid="logout-button"
            >
              <LogOut className="size-4" />
              {tr('Đăng xuất')}
            </Button>
          </CardFooter>
        </Card>
      </div>
    );
  }

  return <>{children}</>;
}
