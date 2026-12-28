import { z } from 'zod';
import { idValue, isoDateText, positiveIntText, requiredText } from './form-field';
import { translate, messageKey } from '@/i18n/translate';

export const allocationRequestFormSchema = z
  .object({
    code: requiredText('Nhập mã đề nghị.'),
    requestedOn: isoDateText('Chọn ngày đề nghị.'),
    receivingAgentCode: z.string(),
    note: z.string(),
    lines: z
      .array(
        z.object({
          templateId: idValue('Chọn mẫu ấn chỉ.'),
          quantity: positiveIntText('Nhập số nguyên từ 1 trở lên.'),
        }),
      )
      .min(1, { message: messageKey('Đề nghị cần ít nhất một dòng.') }),
  })
  .superRefine((data, ctx) => {
    data.lines.forEach((line, index) => {
      if (line.templateId !== '' && data.lines.findIndex((l) => l.templateId === line.templateId) < index) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['lines', index, 'templateId'],
          message: translate('Mỗi mẫu chỉ dùng một dòng.'),
        });
      }
    });
  });

export type AllocationRequestFormValues = z.infer<typeof allocationRequestFormSchema>;
