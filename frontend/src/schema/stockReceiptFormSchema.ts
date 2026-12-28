import { z } from 'zod';
import { translate, messageKey } from '@/i18n/translate';
import { getSerialSchema } from '@/reference-data';
import type { PublicationTemplate } from '@/types/catalog';
import { checkSerialDivisibility, parseSerialRange } from '@/utils/serial-range';
import { idValue, isoDateText, nonNegativeNumberText, positiveIntText, requiredText } from './form-field';

export const receiptHeaderSchema = z.object({
  code: requiredText('Nhập mã phiếu nhập.'),
  receivingCustodianId: idValue('Chọn đơn vị nhận kho.'),
  receivedOn: isoDateText('Chọn ngày nhận.'),
  recordedBy: requiredText('Nhập người ghi nhận.'),
  attachmentRef: z.string(),
});

export const receiptLineSchema = z.object({
  printBatchId: z.string(),
  templateId: idValue('Chọn mẫu ấn chỉ.'),
  quantity: positiveIntText('Nhập số nguyên từ 1 trở lên.'),
  packagingUnitId: idValue('Chọn đơn vị đóng gói.'),
  unitPrice: nonNegativeNumberText('Nhập đơn giá từ 0 trở lên.'),
  serialFrom: z.string(),
  serialTo: z.string(),
});

export const stockReceiptFormBaseSchema = receiptHeaderSchema.extend({
  lines: z.array(receiptLineSchema).min(1, { message: messageKey('Phiếu nhập cần ít nhất một dòng.') }),
});

export type StockReceiptFormValues = z.infer<typeof stockReceiptFormBaseSchema>;
export type StockReceiptLineValues = z.infer<typeof receiptLineSchema>;

export function buildStockReceiptFormSchema(templateById: Map<string, PublicationTemplate>) {
  return stockReceiptFormBaseSchema.superRefine((data, ctx) => {
    data.lines.forEach((line, index) => {
      const detail = templateById.get(line.templateId)?.certificateDetail ?? null;

      if (detail?.trackingMode === 'SERIALIZED') {
        const schema = getSerialSchema(detail.serialSchemaId);
        if (line.serialFrom.trim() === '' || line.serialTo.trim() === '') {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['lines', index, 'serialFrom'],
            message: translate('Nhập đủ dải seri.'),
          });
          return;
        }
        if (!schema) return;
        const parsed = parseSerialRange(line.serialFrom, line.serialTo, schema);
        if (!parsed.ok) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['lines', index, 'serialFrom'],
            message: parsed.error,
          });
          return;
        }
        const quantity = Number(line.quantity);
        if (Number.isInteger(quantity) && quantity > 0) {
          const check = checkSerialDivisibility(parsed.value.serialCount, quantity);
          if (!check.valid && check.reason) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['lines', index, 'quantity'],
              message: check.reason,
            });
          }
        }
      } else if (detail?.trackingMode === 'QUANTITY') {
        if (line.serialFrom.trim() !== '' || line.serialTo.trim() !== '') {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['lines', index, 'serialFrom'],
            message: translate('Mẫu theo số lượng không dùng dải seri.'),
          });
        }
      }
    });
  });
}
