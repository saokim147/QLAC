import { getSerialSchema } from '@/reference-data';
import type { PublicationTemplate } from '@/types/catalog';
import { parseSerialRange } from '@/utils/serial-range';

/** The part of a voucher form line that says how much stock it covers. */
export interface CountableLine {
  templateId: string;
  quantity: string;
  serialFrom: string;
  serialTo: string;
}

/** Serials in the line's range, or its quantity; 0 while the line is incomplete or invalid. */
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

/** Total counted per template id. */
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
