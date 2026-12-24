import { z } from 'zod';
import { idValue, isoDateText, positiveIntText, requiredText } from './form-field';

/** The subordinate's request for stock; serials are left for the superior to fill in. */
export const allocationRequestFormSchema = z
  .object({
    code: requiredText('Vui lòng nhập mã đề nghị.'),
    requestedOn: isoDateText('Vui lòng chọn ngày đề nghị.'),
    receivingAgentCode: z.string(),
    note: z.string(),
    lines: z
      .array(
        z.object({
          templateId: idValue('Vui lòng chọn mẫu ấn chỉ.'),
          quantity: positiveIntText('Số lượng phải là số nguyên lớn hơn 0.'),
        }),
      )
      .min(1, { message: 'Đề nghị cần ít nhất một dòng.' }),
  })
  .superRefine((data, ctx) => {
    data.lines.forEach((line, index) => {
      if (line.templateId !== '' && data.lines.findIndex((l) => l.templateId === line.templateId) < index) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['lines', index, 'templateId'],
          message: 'Mỗi mẫu chỉ dùng một dòng.',
        });
      }
    });
  });

export type AllocationRequestFormValues = z.infer<typeof allocationRequestFormSchema>;
