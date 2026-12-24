import { z } from 'zod';
import { translate, messageKey } from '@/i18n/translate';
import { getSerialSchema, getSubordinates } from '@/reference-data';
import type { PublicationTemplate } from '@/types/catalog';
import type { AllocationRequestLine } from '@/types/custody';
import { checkSerialDivisibility, parseSerialRange } from '@/utils/serial-range';
import { idValue, isoDateText, positiveIntText, requiredText } from './form-field';
import { sumLines } from './voucher-lines';

export const allocationHeaderSchema = z.object({
  code: requiredText('Vui lòng nhập mã phiếu cấp phát.'),
  fromCustodianId: idValue('Vui lòng chọn đơn vị cấp.'),
  toCustodianId: idValue('Vui lòng chọn đơn vị nhận.'),
  allocatedOn: isoDateText('Vui lòng chọn ngày cấp phát.'),
  recordedBy: requiredText('Vui lòng nhập người lập phiếu.'),
  receivingAgentCode: z.string(),
  reason: z.string(),
});

export const allocationLineSchema = z.object({
  templateId: idValue('Vui lòng chọn mẫu ấn chỉ.'),
  quantity: positiveIntText('Số lượng phải là số nguyên lớn hơn 0.'),
  packagingUnitId: idValue('Vui lòng chọn đơn vị đóng gói.'),
  serialFrom: z.string(),
  serialTo: z.string(),
  multiRangeText: z.string(),
});

export const allocationFormBaseSchema = allocationHeaderSchema.extend({
  lines: z.array(allocationLineSchema).min(1, { message: messageKey('Phiếu cấp phát cần ít nhất một dòng.') }),
});

export type AllocationFormValues = z.infer<typeof allocationFormBaseSchema>;
export type AllocationLineValues = z.infer<typeof allocationLineSchema>;

export function buildAllocationFormSchema(
  templateById: Map<string, PublicationTemplate>,
  { needsReason = false, requested }: { needsReason?: boolean; requested?: readonly AllocationRequestLine[] } = {},
) {
  return allocationFormBaseSchema.superRefine((data, ctx) => {
    if (needsReason && data.reason.trim() === '') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reason'],
        message: translate('Vui lòng nhập lý do điều chỉnh.'),
      });
    }

    if (
      data.fromCustodianId.trim() !== '' &&
      data.toCustodianId.trim() !== '' &&
      !getSubordinates(Number(data.fromCustodianId)).some((c) => String(c.id) === data.toCustodianId)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['toCustodianId'],
        message: translate('Chỉ được cấp cho đơn vị cấp dưới trực tiếp.'),
      });
    }

    const totals = sumLines(data.lines, templateById);
    for (const { templateId, quantity } of requested ?? []) {
      const total = totals.get(String(templateId)) ?? 0;
      if (total > quantity) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['lines', data.lines.map((l) => l.templateId).lastIndexOf(String(templateId)), 'quantity'],
          message: translate('Tổng cấp {total} vượt quá {quantity} được đề nghị.', { total, quantity }),
        });
      }
    }

    data.lines.forEach((line, index) => {
      const detail = templateById.get(line.templateId)?.certificateDetail ?? null;

      if (detail?.trackingMode === 'SERIALIZED') {
        const schema = getSerialSchema(detail.serialSchemaId);
        if (line.serialFrom.trim() === '' || line.serialTo.trim() === '') {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['lines', index, 'serialFrom'],
            message: translate('Mẫu quản lý theo seri phải nhập đầy đủ dải seri.'),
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
            message: translate('Mẫu quản lý theo số lượng không sử dụng dải seri.'),
          });
        }
      }
    });
  });
}
