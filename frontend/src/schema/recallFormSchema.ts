import { z } from 'zod';
import { getSerialSchema } from '@/reference-data';
import type { PublicationTemplate } from '@/types/catalog';
import type { RecallLine } from '@/types/custody';
import { parseSerialRange } from '@/utils/serial-range';
import { idValue, isoDateText, positiveIntText, requiredText } from './form-field';

/** Recall sheets: the superior's request and the subordinate's return. */

export const recallRequestFormSchema = z
  .object({
    code: requiredText('Vui lòng nhập mã phiếu thu hồi.'),
    subordinateCustodianId: idValue('Vui lòng chọn đơn vị cấp dưới.'),
    requestedOn: isoDateText('Vui lòng chọn ngày yêu cầu.'),
    dueOn: z.string(),
    reason: requiredText('Vui lòng nhập lý do thu hồi.'),
    lines: z
      .array(
        z.object({
          templateId: idValue('Vui lòng chọn mẫu ấn chỉ.'),
          quantity: positiveIntText('Số lượng phải là số nguyên lớn hơn 0.'),
        }),
      )
      .min(1, { message: 'Phiếu thu hồi cần ít nhất một dòng.' }),
  })
  .superRefine((data, ctx) => {
    if (data.dueOn !== '' && data.dueOn < data.requestedOn) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['dueOn'],
        message: 'Hạn trả không được trước ngày yêu cầu.',
      });
    }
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

export type RecallRequestFormValues = z.infer<typeof recallRequestFormSchema>;

const recallReturnBaseSchema = z.object({
  returnedOn: isoDateText('Vui lòng chọn ngày trả.'),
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
    .min(1, { message: 'Cần trả ít nhất một dòng.' }),
});

export type RecallReturnFormValues = z.infer<typeof recallReturnBaseSchema>;
export type RecallReturnLineValues = RecallReturnFormValues['lines'][number];

/** Serials in the line's range, or its quantity; 0 while the line is incomplete or invalid. */
export function countReturnLine(line: RecallReturnLineValues, template: PublicationTemplate | undefined): number {
  const detail = template?.certificateDetail;
  if (detail?.trackingMode === 'SERIALIZED') {
    const schema = getSerialSchema(detail.serialSchemaId);
    const parsed = schema ? parseSerialRange(line.serialFrom, line.serialTo, schema) : null;
    return parsed?.ok ? parsed.value.serialCount : 0;
  }
  const quantity = Number(line.quantity);
  return Number.isInteger(quantity) && quantity > 0 ? quantity : 0;
}

/** Total returned per template id. */
export function sumReturnLines(
  lines: readonly RecallReturnLineValues[],
  templateById: Map<string, PublicationTemplate>,
): Map<string, number> {
  const totals = new Map<string, number>();
  for (const line of lines) {
    const count = countReturnLine(line, templateById.get(line.templateId));
    totals.set(line.templateId, (totals.get(line.templateId) ?? 0) + count);
  }
  return totals;
}

/** Whether serials are really in stock is decided by the server; this checks format, totals and the reason. */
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
      } else if (countReturnLine(line, undefined) === 0) {
        issue(['lines', index, 'quantity'], 'Số lượng phải là số nguyên lớn hơn 0.');
      }
    });

    const totals = sumReturnLines(data.lines, templateById);
    for (const { templateId, quantity } of requested) {
      const total = totals.get(String(templateId)) ?? 0;
      if (total > quantity) {
        const index = data.lines.map((l) => l.templateId).lastIndexOf(String(templateId));
        const field =
          templateById.get(String(templateId))?.certificateDetail?.trackingMode === 'SERIALIZED'
            ? 'serialFrom'
            : 'quantity';
        issue(['lines', index, field], `Tổng trả ${total} vượt quá ${quantity} được yêu cầu.`);
      }
    }
    const isShort = requested.some((r) => (totals.get(String(r.templateId)) ?? 0) < r.quantity);
    if (isShort && data.shortfallReason.trim() === '') {
      issue(['shortfallReason'], 'Trả thiếu so với yêu cầu thì phải ghi lý do.');
    }
  });
}
