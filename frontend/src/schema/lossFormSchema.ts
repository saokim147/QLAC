import { z } from 'zod';
import { messageKey } from '@/i18n/translate';
import type { RecordLossReportRequest } from '@/types/custody';
import { idValue, isoDateText } from './form-field';
import { checkStockLines, toStockLinePayload, type TemplateById } from './voucher-lines';

export const HELD_BY_UNIT = 'UNIT';

const lossBaseSchema = z.object({
  kind: z.enum(['LOST', 'DAMAGED']),
  retailAgentId: z.string(),
  discoveredOn: isoDateText('Chọn ngày phát hiện.'),
  reason: z.string().trim().min(1, { message: messageKey('Nhập lý do.') }),
  lines: z
    .array(
      z.object({
        templateId: idValue('Chọn mẫu ấn chỉ.'),
        quantity: z.string(),
        serialFrom: z.string().trim(),
        serialTo: z.string().trim(),
      }),
    )
    .min(1, { message: messageKey('Phiếu cần ít nhất một dòng.') }),
});

export type LossFormValues = z.input<typeof lossBaseSchema>;

export function buildLossFormSchema(templateById: TemplateById) {
  return lossBaseSchema.superRefine((data, ctx) => checkStockLines(data.lines, templateById, ctx));
}

export function toLossPayload(
  values: LossFormValues,
  custodianId: number,
  templateById: TemplateById,
): RecordLossReportRequest {
  return {
    kind: values.kind,
    custodianId,
    retailAgentId: values.retailAgentId === HELD_BY_UNIT ? null : Number(values.retailAgentId),
    discoveredOn: values.discoveredOn,
    reason: values.reason.trim(),
    lines: values.lines.map((line) => toStockLinePayload(line, templateById)),
  };
}
