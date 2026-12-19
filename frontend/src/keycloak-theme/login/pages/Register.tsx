import { useRef, useState, type FormEvent } from 'react';
import { Eye, EyeOff, UserPlus } from 'lucide-react';
import type { PageProps } from 'keycloakify/login/pages/PageProps';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { registerFormSchema, type RegisterFormValues } from '@/schema/authFormSchema';
import { AuthShellCard, type AuthBanner } from '../AuthShellCard';
import type { I18n } from '../i18n';
import type { KcContext } from '../KcContext';

type RegisterFieldErrors = Partial<Record<keyof RegisterFormValues, string>>;

function stripHtmlTags(raw: string): string {
  return raw.replace(/<[^>]*>/g, '').trim();
}

export default function Register(
  props: PageProps<Extract<KcContext, { pageId: 'register.ftl' }>, I18n>,
) {
  const { kcContext } = props;
  const { url, messagesPerField, message, profile, realm } = kcContext;
  const emailAsUsername = Boolean(realm.registrationEmailAsUsername);

  const attrs = profile?.attributesByName;

  const [lastName, setLastName] = useState(attrs?.lastName?.value ?? '');
  const [firstName, setFirstName] = useState(attrs?.firstName?.value ?? '');
  const [username, setUsername] = useState(attrs?.username?.value ?? '');
  const [email, setEmail] = useState(attrs?.email?.value ?? '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [clientErrors, setClientErrors] = useState<RegisterFieldErrors>({});
  const submittingRef = useRef(false);

  const serverErrors: RegisterFieldErrors = {
    lastName: messagesPerField.existsError('lastName')
      ? stripHtmlTags(messagesPerField.getFirstError('lastName') ?? '')
      : undefined,
    firstName: messagesPerField.existsError('firstName')
      ? stripHtmlTags(messagesPerField.getFirstError('firstName') ?? '')
      : undefined,
    username: messagesPerField.existsError('username')
      ? stripHtmlTags(messagesPerField.getFirstError('username') ?? '')
      : undefined,
    email: messagesPerField.existsError('email')
      ? stripHtmlTags(messagesPerField.getFirstError('email') ?? '')
      : undefined,
    password: messagesPerField.existsError('password')
      ? stripHtmlTags(messagesPerField.getFirstError('password') ?? '')
      : undefined,
    confirmPassword: messagesPerField.existsError('password-confirm')
      ? stripHtmlTags(messagesPerField.getFirstError('password-confirm') ?? '')
      : undefined,
  };

  const globalServerError = messagesPerField.existsError('global')
    ? stripHtmlTags(messagesPerField.getFirstError('global') ?? '')
    : undefined;

  const firstServerFieldError =
    serverErrors.username ??
    serverErrors.email ??
    serverErrors.password ??
    serverErrors.confirmPassword ??
    serverErrors.lastName ??
    serverErrors.firstName;

  const banner: AuthBanner | null = (() => {
    const errorSummary =
      globalServerError ??
      firstServerFieldError ??
      (message?.type === 'error' ? message.summary : undefined);
    if (errorSummary) {
      return {
        type: 'error',
        title: 'Đăng ký không thành công',
        summaryHtml: errorSummary,
      };
    }
    if (message !== undefined && message.type !== 'error') {
      return {
        type: message.type,
        title: message.type === 'success' ? 'Thành công' : 'Thông báo',
        summaryHtml: message.summary,
      };
    }
    return null;
  })();

  const fieldErrors: RegisterFieldErrors = {
    lastName: clientErrors.lastName ?? serverErrors.lastName,
    firstName: clientErrors.firstName ?? serverErrors.firstName,
    username: clientErrors.username ?? serverErrors.username,
    email: clientErrors.email ?? serverErrors.email,
    password: clientErrors.password ?? serverErrors.password,
    confirmPassword: clientErrors.confirmPassword ?? serverErrors.confirmPassword,
  };

  const clearClientError = (field: keyof RegisterFormValues) => {
    if (clientErrors[field]) {
      setClientErrors((prev) => ({ ...prev, [field]: undefined }));
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    if (submittingRef.current) {
      event.preventDefault();
      return;
    }

    const parsed = registerFormSchema.safeParse({
      lastName,
      firstName,
      username: emailAsUsername ? email : username,
      email,
      password,
      confirmPassword,
    });

    if (!parsed.success) {
      event.preventDefault();
      const nextErrors: RegisterFieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof RegisterFormValues | undefined;
        if (key && !nextErrors[key]) {
          nextErrors[key] = issue.message;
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

  return (
    <AuthShellCard
      activeTab="register"
      loginUrl={url.loginUrl}
      registrationUrl={url.registrationAction}
      showRegisterTab={true}
      banner={banner}
    >
      <form
        id="kc-register-form"
        action={url.registrationAction}
        method="post"
        onSubmit={handleSubmit}
        noValidate
        className="space-y-4"
        data-testid="register-form"
      >
        <FieldGroup className="gap-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field data-invalid={Boolean(fieldErrors.lastName) || undefined}>
              <FieldLabel htmlFor="lastName">Họ và tên đệm</FieldLabel>
              <Input
                id="lastName"
                name="lastName"
                type="text"
                value={lastName}
                onChange={(e) => {
                  setLastName(e.target.value);
                  clearClientError('lastName');
                }}
                onBlur={() => setLastName((prev) => prev.trim())}
                autoComplete="family-name"
                autoFocus
                placeholder="Nguyễn Văn"
                aria-invalid={Boolean(fieldErrors.lastName)}
                className="h-9"
                data-testid="register-lastname-input"
              />
              {fieldErrors.lastName && <FieldError>{fieldErrors.lastName}</FieldError>}
            </Field>

            <Field data-invalid={Boolean(fieldErrors.firstName) || undefined}>
              <FieldLabel htmlFor="firstName">Tên</FieldLabel>
              <Input
                id="firstName"
                name="firstName"
                type="text"
                value={firstName}
                onChange={(e) => {
                  setFirstName(e.target.value);
                  clearClientError('firstName');
                }}
                onBlur={() => setFirstName((prev) => prev.trim())}
                autoComplete="given-name"
                placeholder="An"
                aria-invalid={Boolean(fieldErrors.firstName)}
                className="h-9"
                data-testid="register-firstname-input"
              />
              {fieldErrors.firstName && <FieldError>{fieldErrors.firstName}</FieldError>}
            </Field>
          </div>

          {!emailAsUsername && (
            <Field data-invalid={Boolean(fieldErrors.username) || undefined}>
              <FieldLabel htmlFor="username">Tên đăng nhập</FieldLabel>
              <Input
                id="username"
                name="username"
                type="text"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  clearClientError('username');
                }}
                onBlur={() => setUsername((prev) => prev.trim())}
                autoComplete="username"
                placeholder="nv.an"
                aria-invalid={Boolean(fieldErrors.username)}
                className="h-9"
                data-testid="register-username-input"
              />
              {fieldErrors.username && <FieldError>{fieldErrors.username}</FieldError>}
            </Field>
          )}

          <Field data-invalid={Boolean(fieldErrors.email) || undefined}>
            <FieldLabel htmlFor="email">Email</FieldLabel>
            <Input
              id="email"
              name="email"
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                clearClientError('email');
              }}
              onBlur={() => setEmail((prev) => prev.trim())}
              autoComplete="email"
              placeholder="nv.an@baominh.com.vn"
              aria-invalid={Boolean(fieldErrors.email)}
              className="h-9"
              data-testid="register-email-input"
            />
            {fieldErrors.email && <FieldError>{fieldErrors.email}</FieldError>}
          </Field>

          <Field data-invalid={Boolean(fieldErrors.password) || undefined}>
            <FieldLabel htmlFor="password">Mật khẩu</FieldLabel>
            <div className="relative">
              <Input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  clearClientError('password');
                }}
                autoComplete="new-password"
                placeholder="Tối thiểu 8 ký tự"
                aria-invalid={Boolean(fieldErrors.password)}
                className="h-9 pr-9"
                data-testid="register-password-input"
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
            {fieldErrors.password && <FieldError>{fieldErrors.password}</FieldError>}
          </Field>

          <Field data-invalid={Boolean(fieldErrors.confirmPassword) || undefined}>
            <FieldLabel htmlFor="password-confirm">Xác nhận mật khẩu</FieldLabel>
            <div className="relative">
              <Input
                id="password-confirm"
                name="password-confirm"
                type={showConfirmPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  clearClientError('confirmPassword');
                }}
                autoComplete="new-password"
                placeholder="Nhập lại mật khẩu"
                aria-invalid={Boolean(fieldErrors.confirmPassword)}
                className="h-9 pr-9"
                data-testid="register-confirm-password-input"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                aria-label={showConfirmPassword ? 'Ẩn mật khẩu xác nhận' : 'Hiện mật khẩu xác nhận'}
                className="absolute inset-y-0 right-0 flex items-center px-2.5 text-muted-foreground transition-colors hover:text-foreground"
              >
                {showConfirmPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
            {fieldErrors.confirmPassword && <FieldError>{fieldErrors.confirmPassword}</FieldError>}
          </Field>
        </FieldGroup>

        <Button
          type="submit"
          size="lg"
          className="w-full"
          disabled={isSubmitting}
          data-testid="register-submit-button"
        >
          {isSubmitting ? (
            <>
              <Spinner />
              Đang tạo tài khoản...
            </>
          ) : (
            <>
              <UserPlus className="size-4" />
              Đăng ký tài khoản
            </>
          )}
        </Button>

        <div className="pt-1 text-center text-xs text-muted-foreground">
          Đã có tài khoản?{' '}
          <a
            href={url.loginUrl}
            className="font-medium text-primary underline-offset-4 hover:underline"
            data-testid="switch-to-login-button"
          >
            Đăng nhập ngay
          </a>
        </div>
      </form>
    </AuthShellCard>
  );
}
