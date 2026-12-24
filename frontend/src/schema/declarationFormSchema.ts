import { z } from 'zod';
import { messageKey, translate } from '@/i18n/translate';
import { getSerialSchema } from '@/reference-data';
import type { PublicationTemplate } from '@/types/catalog';
import type { RecordTemporaryDeclarationRequest } from '@/types/custody';
import { parseSerialRange } from '@/utils/serial-range';
import { idValue, isoDateText } from './form-field';
import { countLine } from './voucher-lines';

const declarationBaseSchema = z.object({
  holderCustodianId: idValue('Vui lòng chọn đơn vị bán.'),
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

type TemplateById = Map<string, PublicationTemplate>;

const toIssuedAt = (values: Pick<DeclarationFormValues, 'issuedOn' | 'issuedTime'>) =>
  new Date(`${values.issuedOn}T${values.issuedTime}`);

const isSerialized = (templateId: string, templateById: TemplateById) =>
  templateById.get(templateId)?.certificateDetail?.trackingMode === 'SERIALIZED';

export function buildDeclarationFormSchema(templateById: TemplateById) {
  return declarationBaseSchema.superRefine((data, ctx) => {
    const issue = (path: Array<string | number>, message: string) =>
      ctx.addIssue({ code: z.ZodIssueCode.custom, path, message });

    if (toIssuedAt(data).getTime() > Date.now()) {
      issue(['issuedTime'], translate('Thời gian phát hành không được ở tương lai.'));
    }

    data.lines.forEach((line, index) => {
      if (isSerialized(line.templateId, templateById)) {
        const schema = getSerialSchema(templateById.get(line.templateId)?.certificateDetail?.serialSchemaId);
        const parsed = schema ? parseSerialRange(line.serialFrom, line.serialTo || line.serialFrom, schema) : null;
        if (parsed && !parsed.ok) issue(['lines', index, 'serialFrom'], parsed.error);
      } else if (line.templateId !== '' && countLine(line, undefined) === 0) {
        issue(['lines', index, 'quantity'], translate('Số lượng phải là số nguyên lớn hơn 0.'));
      }
    });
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
    issuedAt: toIssuedAt(values).toISOString(),
    source: values.source,
    lines: values.lines.map((line) => {
      const serialized = isSerialized(line.templateId, templateById);
      return {
        templateId: Number(line.templateId),
        quantity: serialized ? null : Number(line.quantity),
        serialFrom: serialized ? line.serialFrom : null,
        serialTo: serialized ? line.serialTo || line.serialFrom : null,
      };
    }),
  };
}
