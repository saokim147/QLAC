import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, UserPlus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { ApiClientError } from '@/api/client';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { useRegister } from '@/hooks/auth';
import { registerFormSchema, type RegisterFormValues } from '@/schema/authFormSchema';
import { applyServerFieldErrors } from '@/utils/form-errors';

interface RegisterFormProps {
  onSwitchToLogin: () => void;
}

export function RegisterForm({ onSwitchToLogin }: RegisterFormProps) {
  const registerAccount = useRegister();
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [serverError, setServerError] = useState<unknown>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerFormSchema),
    defaultValues: {
      lastName: '',
      firstName: '',
      username: '',
      email: '',
      password: '',
      confirmPassword: '',
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      await registerAccount.mutateAsync(values);
      toast.success('Đăng ký tài khoản thành công.');
    } catch (err) {
      if (err instanceof ApiClientError && Object.keys(err.fieldErrors).length > 0) {
        applyServerFieldErrors(setError, err.fieldErrors);
      }
      setServerError(err);
    }
  });

  const errorHeading =
    serverError instanceof ApiClientError && serverError.statusCode === 409
      ? 'Tài khoản đã tồn tại'
      : undefined;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4" data-testid="register-form">
      <ApiErrorBanner error={serverError} title={errorHeading} />

      <FieldGroup className="gap-3.5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field data-invalid={Boolean(errors.lastName) || undefined}>
            <FieldLabel htmlFor="register-lastname">Họ và tên đệm</FieldLabel>
            <Input
              id="register-lastname"
              type="text"
              autoComplete="family-name"
              autoFocus
              placeholder="Nguyễn Văn"
              aria-invalid={Boolean(errors.lastName)}
              disabled={registerAccount.isPending}
              className="h-9"
              data-testid="register-lastname-input"
              {...register('lastName')}
            />
            <FieldError errors={[errors.lastName]} />
          </Field>

          <Field data-invalid={Boolean(errors.firstName) || undefined}>
            <FieldLabel htmlFor="register-firstname">Tên</FieldLabel>
            <Input
              id="register-firstname"
              type="text"
              autoComplete="given-name"
              placeholder="An"
              aria-invalid={Boolean(errors.firstName)}
              disabled={registerAccount.isPending}
              className="h-9"
              data-testid="register-firstname-input"
              {...register('firstName')}
            />
            <FieldError errors={[errors.firstName]} />
          </Field>
        </div>

        <Field data-invalid={Boolean(errors.username) || undefined}>
          <FieldLabel htmlFor="register-username">Tên đăng nhập</FieldLabel>
          <Input
            id="register-username"
            type="text"
            autoComplete="username"
            placeholder="nv.an"
            aria-invalid={Boolean(errors.username)}
            disabled={registerAccount.isPending}
            className="h-9"
            data-testid="register-username-input"
            {...register('username')}
          />
          <FieldError errors={[errors.username]} />
        </Field>

        <Field data-invalid={Boolean(errors.email) || undefined}>
          <FieldLabel htmlFor="register-email">Email</FieldLabel>
          <Input
            id="register-email"
            type="email"
            autoComplete="email"
            placeholder="nv.an@baominh.com.vn"
            aria-invalid={Boolean(errors.email)}
            disabled={registerAccount.isPending}
            className="h-9"
            data-testid="register-email-input"
            {...register('email')}
          />
          <FieldError errors={[errors.email]} />
        </Field>

        <Field data-invalid={Boolean(errors.password) || undefined}>
          <FieldLabel htmlFor="register-password">Mật khẩu</FieldLabel>
          <div className="relative">
            <Input
              id="register-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="Tối thiểu 8 ký tự"
              aria-invalid={Boolean(errors.password)}
              disabled={registerAccount.isPending}
              className="h-9 pr-9"
              data-testid="register-password-input"
              {...register('password')}
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              disabled={registerAccount.isPending}
              className="absolute inset-y-0 right-0 flex items-center px-2.5 text-muted-foreground transition-colors hover:text-foreground"
            >
              {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
          <FieldError errors={[errors.password]} />
        </Field>

        <Field data-invalid={Boolean(errors.confirmPassword) || undefined}>
          <FieldLabel htmlFor="register-confirm-password">Xác nhận mật khẩu</FieldLabel>
          <div className="relative">
            <Input
              id="register-confirm-password"
              type={showConfirmPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="Nhập lại mật khẩu"
              aria-invalid={Boolean(errors.confirmPassword)}
              disabled={registerAccount.isPending}
              className="h-9 pr-9"
              data-testid="register-confirm-password-input"
              {...register('confirmPassword')}
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword((prev) => !prev)}
              aria-label={showConfirmPassword ? 'Ẩn mật khẩu xác nhận' : 'Hiện mật khẩu xác nhận'}
              disabled={registerAccount.isPending}
              className="absolute inset-y-0 right-0 flex items-center px-2.5 text-muted-foreground transition-colors hover:text-foreground"
            >
              {showConfirmPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
          <FieldError errors={[errors.confirmPassword]} />
        </Field>
      </FieldGroup>

      <Button
        type="submit"
        size="lg"
        className="w-full"
        disabled={registerAccount.isPending}
        data-testid="register-submit-button"
      >
        {registerAccount.isPending ? (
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
        <Button
          type="button"
          variant="link"
          size="xs"
          onClick={onSwitchToLogin}
          disabled={registerAccount.isPending}
          className="px-1"
          data-testid="switch-to-login-button"
        >
          Đăng nhập ngay
        </Button>
      </div>
    </form>
  );
}
