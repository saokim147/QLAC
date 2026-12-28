import { z } from 'zod';
import { translate, messageKey } from '@/i18n/translate';
import { getSerialSchema } from '@/reference-data';
import type { PublicationTemplate } from '@/types/catalog';
import type { RecallLine } from '@/types/custody';
import { parseSerialRange } from '@/utils/serial-range';
import { idValue, isoDateText, positiveIntText, requiredText } from './form-field';
import { countLine, sumLines } from './voucher-lines';

export const recallRequestFormSchema = z
  .object({
    code: requiredText('Nhập mã phiếu thu hồi.'),
    subordinateCustodianId: idValue('Chọn đơn vị cấp dưới.'),
    requestedOn: isoDateText('Chọn ngày yêu cầu.'),
    dueOn: z.string(),
    reason: requiredText('Nhập lý do thu hồi.'),
    lines: z
      .array(
        z.object({
          templateId: idValue('Chọn mẫu ấn chỉ.'),
          quantity: positiveIntText('Nhập số nguyên từ 1 trở lên.'),
        }),
      )
      .min(1, { message: messageKey('Phiếu thu hồi cần ít nhất một dòng.') }),
  })
  .superRefine((data, ctx) => {
    if (data.dueOn !== '' && data.dueOn < data.requestedOn) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['dueOn'],
        message: translate('Hạn trả không được trước ngày yêu cầu.'),
      });
    }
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

export type RecallRequestFormValues = z.infer<typeof recallRequestFormSchema>;

const recallReturnBaseSchema = z.object({
  returnedOn: isoDateText('Chọn ngày trả.'),
  scheduleRef: z.string(),
  shortfallReason: z.string(),
  lines: z
    .array(
      z.object({
        templateId: z.string(),
        quantity: z.string(),
        serialFrom: z.string(),
        serialTo: z.string(),
      }),
    )
    .min(1, { message: messageKey('Cần trả ít nhất một dòng.') }),
});

export type RecallReturnFormValues = z.infer<typeof recallReturnBaseSchema>;

export function buildRecallReturnFormSchema(
  requested: readonly RecallLine[],
  templateById: Map<string, PublicationTemplate>,
) {
  return recallReturnBaseSchema.superRefine((data, ctx) => {
    const issue = (path: Array<string | number>, message: string) =>
      ctx.addIssue({ code: z.ZodIssueCode.custom, path, message });

    data.lines.forEach((line, index) => {
      const detail = templateById.get(line.templateId)?.certificateDetail;
      if (detail?.trackingMode === 'SERIALIZED') {
        const schema = getSerialSchema(detail.serialSchemaId);
        const parsed = schema ? parseSerialRange(line.serialFrom, line.serialTo, schema) : null;
        if (parsed && !parsed.ok) issue(['lines', index, 'serialFrom'], parsed.error);
      } else if (countLine(line, undefined) === 0) {
        issue(['lines', index, 'quantity'], translate('Nhập số nguyên từ 1 trở lên.'));
      }
    });

    const totals = sumLines(data.lines, templateById);
    for (const { templateId, quantity } of requested) {
      const total = totals.get(String(templateId)) ?? 0;
      if (total > quantity) {
        const index = data.lines.map((l) => l.templateId).lastIndexOf(String(templateId));
        const field =
          templateById.get(String(templateId))?.certificateDetail?.trackingMode === 'SERIALIZED'
            ? 'serialFrom'
            : 'quantity';
        issue(['lines', index, field], translate('Tổng trả {total} vượt quá {quantity} được yêu cầu.', {
          total,
          quantity,
        }));
      }
    }
    const isShort = requested.some((r) => (totals.get(String(r.templateId)) ?? 0) < r.quantity);
    if (isShort && data.shortfallReason.trim() === '') {
      issue(['shortfallReason'], translate('Trả thiếu thì phải ghi lý do.'));
    }
  });
}
