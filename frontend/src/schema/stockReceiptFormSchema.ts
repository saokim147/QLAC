import { z } from 'zod';
import { getSerialSchema } from '@/reference-data';
import type { PublicationTemplate } from '@/types/catalog';
import { checkSerialDivisibility, parseSerialRange } from '@/utils/serial-range';
import { idValue, isoDateText, nonNegativeNumberText, positiveIntText, requiredText } from './form-field';

/** Stock receipt sheet: header plus a line array (useFieldArray). */

export const receiptHeaderSchema = z.object({
  code: requiredText('Vui lòng nhập mã phiếu nhập.'),
  receivingCustodianId: idValue('Vui lòng chọn đơn vị nhận kho.'),
  receivedOn: isoDateText('Vui lòng chọn ngày nhận.'),
  recordedBy: requiredText('Vui lòng nhập người ghi nhận.'),
  attachmentRef: z.string(),
});

export const receiptLineSchema = z.object({
  printBatchId: z.string(),
  templateId: idValue('Vui lòng chọn mẫu ấn chỉ.'),
  quantity: positiveIntText('Số lượng phải là số nguyên lớn hơn 0.'),
  packagingUnitId: idValue('Vui lòng chọn đơn vị đóng gói.'),
  unitPrice: nonNegativeNumberText('Đơn giá phải là số không âm.'),
  serialFrom: z.string(),
  serialTo: z.string(),
});

export const stockReceiptFormBaseSchema = receiptHeaderSchema.extend({
  lines: z.array(receiptLineSchema).min(1, { message: 'Phiếu nhập cần ít nhất một dòng.' }),
});

export type StockReceiptFormValues = z.infer<typeof stockReceiptFormBaseSchema>;
export type StockReceiptLineValues = z.infer<typeof receiptLineSchema>;

/**
 * Builds the receipt schema against the visible templates. Per line:
 * SERIALIZED templates need a schema-valid ordered range whose serial count divides
 * the quantity (mirrors CustodyStockLedger); QUANTITY templates must not carry a range.
 */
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
            message: 'Mẫu quản lý theo seri phải nhập đầy đủ dải seri.',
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
            message: 'Mẫu quản lý theo số lượng không sử dụng dải seri.',
          });
        }
      }
    });
  });
}
