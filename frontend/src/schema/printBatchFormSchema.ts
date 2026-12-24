import { z } from 'zod';
import { translate, messageKey } from '@/i18n/translate';
import { getSerialSchema } from '@/reference-data';
import type { PublicationTemplate } from '@/types/catalog';
import { parseSerialRange } from '@/utils/serial-range';
import {
  idValue,
  isoDateText,
  nonNegativeNumberText,
  positiveIntText,
} from './form-field';

export const printBatchFormBaseSchema = z.object({
  templateId: idValue('Vui lòng chọn mẫu ấn chỉ.'),
  printerId: idValue('Vui lòng chọn nhà in.'),
  printedOn: isoDateText('Vui lòng chọn ngày in.'),
  quantity: positiveIntText('Số lượng phải là số nguyên lớn hơn 0.'),
  quantityUnitId: idValue('Vui lòng chọn đơn vị tính.'),
  unitCost: nonNegativeNumberText('Đơn giá in phải là số không âm.'),
  currency: z.string().trim().length(3, { message: messageKey('Tiền tệ phải đúng 3 ký tự (VD: VND).') }),
  serialFrom: z.string(),
  serialTo: z.string(),
});

export type PrintBatchFormValues = z.infer<typeof printBatchFormBaseSchema>;

export function buildPrintBatchFormSchema(templates: readonly PublicationTemplate[]) {
  const templateById = new Map(templates.map((t) => [String(t.id), t]));
  return printBatchFormBaseSchema.superRefine((data, ctx) => {
    const detail = templateById.get(data.templateId)?.certificateDetail ?? null;
    if (detail?.trackingMode !== 'SERIALIZED') return;
    const schema = getSerialSchema(detail.serialSchemaId);
    if (!schema) return;

    if (data.serialFrom.trim() === '' || data.serialTo.trim() === '') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['serialFrom'],
        message: translate('Mẫu quản lý theo seri phải nhập đầy đủ dải seri.'),
      });
      return;
    }
    const parsed = parseSerialRange(data.serialFrom, data.serialTo, schema);
    if (!parsed.ok) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['serialFrom'], message: parsed.error });
    }
  });
}
