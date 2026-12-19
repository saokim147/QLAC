import type { ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Info, LogIn, UserPlus } from 'lucide-react';
import { kcSanitize } from 'keycloakify/lib/kcSanitize';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { cn } from 'cn';

export interface AuthBanner {
  type: 'error' | 'warning' | 'success' | 'info';
  title: string;
  summaryHtml: string;
}

interface AuthShellCardProps {
  activeTab: 'login' | 'register';
  loginUrl: string;
  registrationUrl?: string;
  showRegisterTab: boolean;
  banner?: AuthBanner | null;
  children: ReactNode;
}

export function AuthShellCard({
  activeTab,
  loginUrl,
  registrationUrl,
  showRegisterTab,
  banner,
  children,
}: AuthShellCardProps) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/30 p-4">
      <Card className="w-full max-w-md shadow-sm" data-testid="auth-signin-card">
        <CardHeader className="space-y-2 text-center">
          <div className="mx-auto flex size-11 items-center justify-center rounded-xl bg-primary text-sm font-bold text-primary-foreground">
            QL
          </div>
          <CardTitle className="text-xl">QLAC — Quản lý Ấn chỉ Bảo hiểm</CardTitle>
          <CardDescription>
            {activeTab === 'login'
              ? 'Đăng nhập tài khoản Bảo Minh SSO để truy cập danh mục mẫu ấn chỉ và tồn kho đơn vị.'
              : 'Tạo tài khoản mới để gửi yêu cầu phân quyền đơn vị quản lý ấn chỉ.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {showRegisterTab && registrationUrl && (
            <div
              role="tablist"
              aria-label="Chế độ xác thực"
              className="grid h-9 w-full grid-cols-2 items-center rounded-lg bg-muted p-[3px] text-muted-foreground"
            >
              <a
                role="tab"
                aria-selected={activeTab === 'login'}
                href={loginUrl}
                data-testid="auth-tab-login"
                className={cn(
                  'inline-flex h-[calc(100%-1px)] items-center justify-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-sm font-medium whitespace-nowrap transition-all',
                  activeTab === 'login'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-foreground/60 hover:text-foreground',
                )}
              >
                <LogIn className="size-3.5" />
                Đăng nhập
              </a>
              <a
                role="tab"
                aria-selected={activeTab === 'register'}
                href={registrationUrl}
                data-testid="auth-tab-register"
                className={cn(
                  'inline-flex h-[calc(100%-1px)] items-center justify-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-sm font-medium whitespace-nowrap transition-all',
                  activeTab === 'register'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-foreground/60 hover:text-foreground',
                )}
              >
                <UserPlus className="size-3.5" />
                Đăng ký
              </a>
            </div>
          )}

          {banner && (
            <Alert
              variant={banner.type === 'error' ? 'destructive' : 'default'}
              data-testid={banner.type === 'error' ? 'api-error-banner' : 'auth-info-banner'}
            >
              {banner.type === 'error' || banner.type === 'warning' ? (
                <AlertCircle />
              ) : banner.type === 'success' ? (
                <CheckCircle2 />
              ) : (
                <Info />
              )}
              <AlertTitle>{banner.title}</AlertTitle>
              <AlertDescription>
                <span
                  dangerouslySetInnerHTML={{
                    __html: kcSanitize(banner.summaryHtml),
                  }}
                />
              </AlertDescription>
            </Alert>
          )}

          {children}
        </CardContent>
      </Card>
    </div>
  );
}
