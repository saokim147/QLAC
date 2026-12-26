import { z } from 'zod';
import { messageKey, translate } from '@/i18n/translate';
import type { AgentTransferDirection, RecordAgentTransferRequest } from '@/types/custody';
import { todayIsoDate } from '@/utils/date';
import { idValue, isoDateText, requiredText } from './form-field';
import { checkStockLines, toStockLinePayload, type TemplateById } from './voucher-lines';

const agentTransferBaseSchema = z.object({
  code: requiredText('Vui lòng nhập mã phiếu.'),
  retailAgentId: idValue('Vui lòng chọn đại lý.'),
  transferredOn: isoDateText('Vui lòng chọn ngày giao nhận.'),
  note: z.string(),
  lines: z
    .array(
      z.object({
        templateId: idValue('Vui lòng chọn mẫu ấn chỉ.'),
        quantity: z.string(),
        serialFrom: z.string().trim(),
        serialTo: z.string().trim(),
      }),
    )
    .min(1, { message: messageKey('Phiếu cần ít nhất một dòng.') }),
});

export type AgentTransferFormValues = z.input<typeof agentTransferBaseSchema>;

export function buildAgentTransferFormSchema(templateById: TemplateById) {
  return agentTransferBaseSchema.superRefine((data, ctx) => {
    if (data.transferredOn > todayIsoDate()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['transferredOn'],
        message: translate('Ngày giao nhận không được ở tương lai.'),
      });
    }
    checkStockLines(data.lines, templateById, ctx);
  });
}

export function toAgentTransferPayload(
  values: AgentTransferFormValues,
  direction: AgentTransferDirection,
  custodianId: number,
  templateById: TemplateById,
): RecordAgentTransferRequest {
  return {
    code: values.code,
    direction,
    custodianId,
    retailAgentId: Number(values.retailAgentId),
    transferredOn: values.transferredOn,
    note: values.note,
    lines: values.lines.map((line) => toStockLinePayload(line, templateById)),
  };
}
