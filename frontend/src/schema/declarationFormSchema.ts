import { z } from 'zod';
import { messageKey, translate } from '@/i18n/translate';
import type { RecordTemporaryDeclarationRequest } from '@/types/custody';
import { idValue, isoDateText } from './form-field';
import { checkStockLines, toStockLinePayload, type TemplateById } from './voucher-lines';

export const SOLD_BY_UNIT = 'UNIT';

const declarationBaseSchema = z.object({
  holderCustodianId: idValue('Vui lòng chọn đơn vị bán.'),
  retailAgentId: z.string(),
  issuedOn: isoDateText('Vui lòng chọn ngày phát hành.'),
  issuedTime: z.string().regex(/^\d{2}:\d{2}$/, { message: messageKey('Vui lòng nhập giờ phát hành.') }),
  source: z.enum(['PHONE', 'FAX', 'QUICK_REPORT'], {
    errorMap: () => ({ message: messageKey('Vui lòng chọn nguồn tin.') }),
  }),
  lines: z
    .array(
      z.object({
        templateId: idValue('Vui lòng chọn mẫu ấn chỉ.'),
        quantity: z.string(),
        serialFrom: z.string().trim(),
        serialTo: z.string().trim(),
      }),
    )
    .min(1, { message: messageKey('Khai báo cần ít nhất một dòng.') }),
});

export type DeclarationFormValues = z.input<typeof declarationBaseSchema>;

const toIssuedAt = (values: Pick<DeclarationFormValues, 'issuedOn' | 'issuedTime'>) =>
  new Date(`${values.issuedOn}T${values.issuedTime}`);

export function buildDeclarationFormSchema(templateById: TemplateById) {
  return declarationBaseSchema.superRefine((data, ctx) => {
    if (toIssuedAt(data).getTime() > Date.now()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['issuedTime'],
        message: translate('Thời gian phát hành không được ở tương lai.'),
      });
    }

    checkStockLines(data.lines, templateById, ctx);
  });
}

export function toDeclarationPayload(
  values: DeclarationFormValues,
  declaringCustodianId: number,
  templateById: TemplateById,
): RecordTemporaryDeclarationRequest {
  return {
    declaringCustodianId,
    holderCustodianId: Number(values.holderCustodianId),
    retailAgentId: values.retailAgentId === SOLD_BY_UNIT ? null : Number(values.retailAgentId),
    issuedAt: toIssuedAt(values).toISOString(),
    source: values.source,
    lines: values.lines.map((line) => toStockLinePayload(line, templateById)),
  };
}
