import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, LogIn } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { ApiClientError } from '@/api/client';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { useLogin } from '@/hooks/auth';
import { loginFormSchema, type LoginFormValues } from '@/schema/authFormSchema';
import { applyServerFieldErrors } from '@/utils/form-errors';

interface LoginFormProps {
  onSwitchToRegister: () => void;
}

export function LoginForm({ onSwitchToRegister }: LoginFormProps) {
  const login = useLogin();
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<unknown>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginFormSchema),
    defaultValues: {
      username: '',
      password: '',
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      await login.mutateAsync(values);
    } catch (err) {
      if (err instanceof ApiClientError && Object.keys(err.fieldErrors).length > 0) {
        applyServerFieldErrors(setError, err.fieldErrors);
      }
      setServerError(err);
    }
  });

  const errorHeading =
    serverError instanceof ApiClientError && serverError.statusCode === 401
      ? 'Đăng nhập không thành công'
      : undefined;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4" data-testid="login-form">
      <ApiErrorBanner error={serverError} title={errorHeading} />

      <FieldGroup className="gap-3.5">
        <Field data-invalid={Boolean(errors.username) || undefined}>
          <FieldLabel htmlFor="login-username">Tên đăng nhập hoặc Email</FieldLabel>
          <Input
            id="login-username"
            type="text"
            autoComplete="username"
            autoFocus
            placeholder="Nhập tên đăng nhập hoặc email"
            aria-invalid={Boolean(errors.username)}
            disabled={login.isPending}
            className="h-9"
            data-testid="login-username-input"
            {...register('username')}
          />
          <FieldError errors={[errors.username]} />
        </Field>

        <Field data-invalid={Boolean(errors.password) || undefined}>
          <FieldLabel htmlFor="login-password">Mật khẩu</FieldLabel>
          <div className="relative">
            <Input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Nhập mật khẩu"
              aria-invalid={Boolean(errors.password)}
              disabled={login.isPending}
              className="h-9 pr-9"
              data-testid="login-password-input"
              {...register('password')}
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              disabled={login.isPending}
              className="absolute inset-y-0 right-0 flex items-center px-2.5 text-muted-foreground transition-colors hover:text-foreground"
            >
              {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
          <FieldError errors={[errors.password]} />
        </Field>
      </FieldGroup>

      <Button
        type="submit"
        size="lg"
        className="w-full"
        disabled={login.isPending}
        data-testid="login-submit-button"
      >
        {login.isPending ? (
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

      <div className="pt-1 text-center text-xs text-muted-foreground">
        Chưa có tài khoản?{' '}
        <Button
          type="button"
          variant="link"
          size="xs"
          onClick={onSwitchToRegister}
          disabled={login.isPending}
          className="px-1"
          data-testid="switch-to-register-button"
        >
          Đăng ký tài khoản mới
        </Button>
      </div>
    </form>
  );
}
