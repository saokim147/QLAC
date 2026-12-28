import type { PrintBatch } from '@/types/catalog';
import { formatSerialSequence, tryParseSerialSequence, type SerialSchemaLike } from '@/utils/serial-range';

interface PrintedRange {
  batch: PrintBatch;
  from: number;
  to: number;
}

function printedRanges(batches: readonly PrintBatch[], schema: SerialSchemaLike): PrintedRange[] {
  return batches.flatMap((batch) => {
    const from = tryParseSerialSequence(batch.serialFrom, schema);
    const to = tryParseSerialSequence(batch.serialTo, schema);
    return from === null || to === null ? [] : [{ batch, from, to }];
  });
}

function formatWithinSchema(sequence: number, schema: SerialSchemaLike): string {
  return String(sequence).length > schema.sequenceLength ? '' : formatSerialSequence(sequence, schema);
}

function serialsPerUnit(ranges: readonly PrintedRange[], quantityUnitId: string): number {
  const latest = ranges
    .filter(({ batch }) => String(batch.quantityUnitId) === quantityUnitId)
    .reduce<PrintedRange | null>((last, range) => (last && last.batch.id > range.batch.id ? last : range), null);
  if (!latest) return 1;
  const perUnit = (latest.to - latest.from + 1) / latest.batch.quantity;
  return Number.isInteger(perUnit) ? perUnit : 1;
}

export function suggestBatchSerialFrom(templateBatches: readonly PrintBatch[], schema: SerialSchemaLike): string {
  const last = printedRanges(templateBatches, schema).reduce((max, { to }) => Math.max(max, to), 0);
  return formatWithinSchema(last + 1, schema);
}

export function suggestBatchSerialTo(
  templateBatches: readonly PrintBatch[],
  schema: SerialSchemaLike,
  serialFrom: string,
  quantity: string,
  quantityUnitId: string,
): string {
  const ranges = printedRanges(templateBatches, schema);
  const from = tryParseSerialSequence(serialFrom.trim(), schema);
  const units = Number(quantity);
  if (from === null || !Number.isSafeInteger(units) || units <= 0) return '';

  const to = from + units * serialsPerUnit(ranges, quantityUnitId) - 1;
  const overlaps = ranges.some((range) => range.from <= to && from <= range.to);
  return overlaps ? '' : formatWithinSchema(to, schema);
}
