import { z } from 'zod';
import { messageKey } from '@/i18n/translate';
import { PERMISSIONS } from '@/types/permissions';
import { requiredText } from './form-field';

export const roleFormSchema = z.object({
  name: z.string().regex(/^[a-z][a-z0-9_]{2,49}$/, {
    message: messageKey('Dùng 3–50 chữ thường không dấu, số hoặc dấu gạch dưới, bắt đầu bằng chữ.'),
  }),
  label: requiredText('Vui lòng nhập tên vai trò.').max(100, { message: messageKey('Tên vai trò tối đa 100 ký tự.') }),
  permissions: z.array(z.enum(PERMISSIONS)),
});

export type RoleFormValues = z.infer<typeof roleFormSchema>;
