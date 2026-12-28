/* eslint-disable @typescript-eslint/no-unused-vars */
import { i18nBuilder } from 'keycloakify/login';
import type { ThemeName } from '../kc.gen';

const { useI18n, ofTypeI18n } = i18nBuilder
  .withThemeName<ThemeName>()
  .withCustomTranslations({
    en: {
      invalidUserMessage: 'Tên đăng nhập hoặc mật khẩu không chính xác.',
      invalidUsernameMessage: 'Tên đăng nhập không hợp lệ.',
      invalidUsernameOrEmailMessage: 'Tên đăng nhập hoặc email không hợp lệ.',
      invalidPasswordMessage: 'Mật khẩu không hợp lệ.',
      invalidEmailMessage: 'Địa chỉ email không hợp lệ.',
      accountDisabledMessage: 'Tài khoản đã bị khóa. Hãy liên hệ quản trị viên.',
      missingFirstNameMessage: 'Nhập tên.',
      missingLastNameMessage: 'Nhập họ và tên đệm.',
      missingEmailMessage: 'Nhập email.',
      missingUsernameMessage: 'Nhập tên đăng nhập.',
      missingPasswordMessage: 'Nhập mật khẩu.',
      notMatchPasswordMessage: 'Mật khẩu xác nhận không khớp.',
      invalidPasswordConfirmMessage: 'Mật khẩu xác nhận không khớp.',
      usernameExistsMessage: 'Tên đăng nhập này đã tồn tại.',
      emailExistsMessage: 'Email này đã được sử dụng.',
      invalidPasswordMinLengthMessage: 'Mật khẩu phải có ít nhất {0} ký tự.',
    },
  })
  .build();

type I18n = typeof ofTypeI18n;

export { useI18n, type I18n };
