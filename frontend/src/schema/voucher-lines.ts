import { z } from 'zod';
import { translate } from '@/i18n/translate';
import { getSerialSchema } from '@/reference-data';
import type { PublicationTemplate } from '@/types/catalog';
import { parseSerialRange } from '@/utils/serial-range';

export interface CountableLine {
  templateId: string;
  quantity: string;
  serialFrom: string;
  serialTo: string;
}

export function countLine(line: CountableLine, template: PublicationTemplate | undefined): number {
  const detail = template?.certificateDetail;
  if (detail?.trackingMode === 'SERIALIZED') {
    const schema = getSerialSchema(detail.serialSchemaId);
    const parsed = schema ? parseSerialRange(line.serialFrom, line.serialTo, schema) : null;
    return parsed?.ok ? parsed.value.serialCount : 0;
  }
  const quantity = Number(line.quantity);
  return Number.isInteger(quantity) && quantity > 0 ? quantity : 0;
}

export function sumLines(
  lines: readonly CountableLine[],
  templateById: Map<string, PublicationTemplate>,
): Map<string, number> {
  const totals = new Map<string, number>();
  for (const line of lines) {
    const count = countLine(line, templateById.get(line.templateId));
    totals.set(line.templateId, (totals.get(line.templateId) ?? 0) + count);
  }
  return totals;
}

export type TemplateById = Map<string, PublicationTemplate>;

const isSerialized = (templateId: string, templateById: TemplateById) =>
  templateById.get(templateId)?.certificateDetail?.trackingMode === 'SERIALIZED';

export function checkStockLines(lines: readonly CountableLine[], templateById: TemplateById, ctx: z.RefinementCtx) {
  const issue = (index: number, field: string, message: string) =>
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['lines', index, field], message });

  lines.forEach((line, index) => {
    if (isSerialized(line.templateId, templateById)) {
      const schema = getSerialSchema(templateById.get(line.templateId)?.certificateDetail?.serialSchemaId);
      const parsed = schema ? parseSerialRange(line.serialFrom, line.serialTo || line.serialFrom, schema) : null;
      if (parsed && !parsed.ok) issue(index, 'serialFrom', parsed.error);
    } else if (line.templateId !== '' && countLine(line, undefined) === 0) {
      issue(index, 'quantity', translate('Số lượng phải là số nguyên lớn hơn 0.'));
    }
  });
}

export function toStockLinePayload(line: CountableLine, templateById: TemplateById) {
  const serialized = isSerialized(line.templateId, templateById);
  return {
    templateId: Number(line.templateId),
    quantity: serialized ? null : Number(line.quantity),
    serialFrom: serialized ? line.serialFrom : null,
    serialTo: serialized ? line.serialTo || line.serialFrom : null,
  };
}
