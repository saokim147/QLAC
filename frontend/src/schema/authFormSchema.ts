import { z } from 'zod';
import { translate, messageKey } from '@/i18n/translate';
import { requiredText } from '@/schema/form-field';

export const loginFormSchema = z.object({
  username: requiredText('Vui lòng nhập tên đăng nhập hoặc email.').pipe(
    z.string().max(254, { message: messageKey('Tên đăng nhập tối đa 254 ký tự.') }),
  ),
  password: z
    .string()
    .min(1, { message: messageKey('Vui lòng nhập mật khẩu.') })
    .max(256, { message: messageKey('Mật khẩu tối đa 256 ký tự.') }),
});

export type LoginFormValues = z.infer<typeof loginFormSchema>;

export const registerFormSchema = z
  .object({
    lastName: requiredText('Vui lòng nhập họ và tên đệm.').pipe(
      z.string().max(100, { message: messageKey('Họ và tên đệm tối đa 100 ký tự.') }),
    ),
    firstName: requiredText('Vui lòng nhập tên.').pipe(
      z.string().max(100, { message: messageKey('Tên tối đa 100 ký tự.') }),
    ),
    username: requiredText('Vui lòng nhập tên đăng nhập.').pipe(
      z
        .string()
        .min(3, { message: messageKey('Tên đăng nhập phải từ 3 đến 64 ký tự.') })
        .max(64, { message: messageKey('Tên đăng nhập phải từ 3 đến 64 ký tự.') })
        .regex(/^[a-zA-Z0-9._-]+$/, {
          message: messageKey("Tên đăng nhập chỉ được chứa chữ cái, chữ số và các ký tự '.', '_', '-'."),
        }),
    ),
    email: requiredText('Vui lòng nhập email.').pipe(
      z
        .string()
        .max(254, { message: messageKey('Email tối đa 254 ký tự.') })
        .email({ message: messageKey('Địa chỉ email không hợp lệ.') }),
    ),
    password: z
      .string()
      .min(1, { message: messageKey('Vui lòng nhập mật khẩu.') })
      .min(8, { message: messageKey('Mật khẩu phải có ít nhất 8 ký tự.') })
      .max(256, { message: messageKey('Mật khẩu tối đa 256 ký tự.') }),
    confirmPassword: z.string().min(1, { message: messageKey('Vui lòng xác nhận mật khẩu.') }),
  })
  .superRefine((data, ctx) => {
    if (data.confirmPassword.length > 0 && data.password !== data.confirmPassword) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['confirmPassword'],
        message: translate('Mật khẩu xác nhận không khớp.'),
      });
    }
  });

export type RegisterFormValues = z.infer<typeof registerFormSchema>;
