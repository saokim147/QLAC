import { useRef, useState, type FormEvent } from 'react';
import { Eye, EyeOff, LogIn } from 'lucide-react';
import type { PageProps } from 'keycloakify/login/pages/PageProps';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { loginFormSchema } from '@/schema/authFormSchema';
import { AuthShellCard, type AuthBanner } from '../AuthShellCard';
import type { I18n } from '../i18n';
import type { KcContext } from '../KcContext';

function stripHtmlTags(raw: string): string {
  return raw.replace(/<[^>]*>/g, '').trim();
}

export default function Login(
  props: PageProps<Extract<KcContext, { pageId: 'login.ftl' }>, I18n>,
) {
  const { kcContext } = props;
  const {
    realm,
    url,
    usernameHidden,
    login,
    auth,
    registrationDisabled,
    messagesPerField,
    message,
  } = kcContext;

  const canRegister = Boolean(realm.password && realm.registrationAllowed && !registrationDisabled);

  const [username, setUsername] = useState(login.username ?? '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [clientErrors, setClientErrors] = useState<{ username?: string; password?: string }>({});
  const submittingRef = useRef(false);

  const serverCredentialError = messagesPerField.existsError('username', 'password')
    ? stripHtmlTags(messagesPerField.getFirstError('username', 'password') ?? '')
    : undefined;

  const usernameError = clientErrors.username ?? (!usernameHidden ? serverCredentialError : undefined);
  const passwordError = clientErrors.password ?? (usernameHidden ? serverCredentialError : undefined);

  const banner: AuthBanner | null = (() => {
    if (serverCredentialError) {
      return {
        type: 'error',
        title: 'Đăng nhập không thành công',
        summaryHtml: serverCredentialError,
      };
    }
    if (message !== undefined && (message.type !== 'warning' || !kcContext.isAppInitiatedAction)) {
      return {
        type: message.type,
        title:
          message.type === 'error'
            ? 'Đăng nhập không thành công'
            : message.type === 'success'
              ? 'Thành công'
              : 'Thông báo',
        summaryHtml: message.summary,
      };
    }
    return null;
  })();

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    if (submittingRef.current) {
      event.preventDefault();
      return;
    }

    const candidate = {
      username: usernameHidden ? (auth?.attemptedUsername ?? 'user') : username,
      password,
    };

    const parsed = loginFormSchema.safeParse(candidate);
    if (!parsed.success) {
      event.preventDefault();
      const nextErrors: { username?: string; password?: string } = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === 'username' && !nextErrors.username) {
          nextErrors.username = issue.message;
        } else if (field === 'password' && !nextErrors.password) {
          nextErrors.password = issue.message;
        }
      }
      setClientErrors(nextErrors);
      return;
    }

    setClientErrors({});
    submittingRef.current = true;
    window.setTimeout(() => {
      setIsSubmitting(true);
    }, 0);
  };

  const usernameLabel = !realm.loginWithEmailAllowed
    ? 'Tên đăng nhập'
    : !realm.registrationEmailAsUsername
      ? 'Tên đăng nhập hoặc Email'
      : 'Email';

  return (
    <AuthShellCard
      activeTab="login"
      loginUrl={url.loginUrl}
      registrationUrl={url.registrationUrl}
      showRegisterTab={canRegister}
      banner={banner}
    >
      {realm.password && (
        <form
          id="kc-form-login"
          action={url.loginAction}
          method="post"
          onSubmit={handleSubmit}
          noValidate
          className="space-y-4"
          data-testid="login-form"
        >
          <FieldGroup className="gap-3.5">
            {!usernameHidden && (
              <Field data-invalid={Boolean(usernameError) || undefined}>
                <FieldLabel htmlFor="username">{usernameLabel}</FieldLabel>
                <Input
                  id="username"
                  name="username"
                  type="text"
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (clientErrors.username) {
                      setClientErrors((prev) => ({ ...prev, username: undefined }));
                    }
                  }}
                  onBlur={() => setUsername((prev) => prev.trim())}
                  autoComplete="username"
                  autoFocus
                  placeholder="Nhập tên đăng nhập hoặc email"
                  aria-invalid={Boolean(usernameError)}
                  className="h-9"
                  data-testid="login-username-input"
                />
                {usernameError && <FieldError>{usernameError}</FieldError>}
              </Field>
            )}

            <Field data-invalid={Boolean(passwordError) || undefined}>
              <div className="flex items-center justify-between">
                <FieldLabel htmlFor="password">Mật khẩu</FieldLabel>
                {realm.resetPasswordAllowed && (
                  <a
                    href={url.loginResetCredentialsUrl}
                    className="text-xs text-primary underline-offset-4 hover:underline"
                  >
                    Quên mật khẩu?
                  </a>
                )}
              </div>
              <div className="relative">
                <Input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (clientErrors.password) {
                      setClientErrors((prev) => ({ ...prev, password: undefined }));
                    }
                  }}
                  autoComplete="current-password"
                  placeholder="Nhập mật khẩu"
                  aria-invalid={Boolean(passwordError)}
                  className="h-9 pr-9"
                  data-testid="login-password-input"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  className="absolute inset-y-0 right-0 flex items-center px-2.5 text-muted-foreground transition-colors hover:text-foreground"
                >
                  {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
              {passwordError && <FieldError>{passwordError}</FieldError>}
            </Field>

            {realm.rememberMe && !usernameHidden && (
              <label
                htmlFor="rememberMe"
                className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground select-none"
              >
                <input
                  id="rememberMe"
                  name="rememberMe"
                  type="checkbox"
                  defaultChecked={Boolean(login.rememberMe)}
                  className="size-3.5 rounded border-input accent-primary"
                />
                Ghi nhớ phiên đăng nhập
              </label>
            )}
          </FieldGroup>

          <input
            type="hidden"
            id="id-hidden-input"
            name="credentialId"
            value={auth?.selectedCredential ?? ''}
          />

          <Button
            id="kc-login"
            name="login"
            type="submit"
            size="lg"
            className="w-full"
            disabled={isSubmitting}
            data-testid="login-submit-button"
          >
            {isSubmitting ? (
              <>
                <Spinner />
                Đang đăng nhập...
              </>
            ) : (
              <>
                <LogIn className="size-4" />
                Đăng nhập
              </>
            )}
          </Button>

          {canRegister && (
            <div className="pt-1 text-center text-xs text-muted-foreground">
              Chưa có tài khoản?{' '}
              <a
                href={url.registrationUrl}
                className="font-medium text-primary underline-offset-4 hover:underline"
                data-testid="switch-to-register-button"
              >
                Đăng ký tài khoản mới
              </a>
            </div>
          )}
        </form>
      )}
    </AuthShellCard>
  );
}
