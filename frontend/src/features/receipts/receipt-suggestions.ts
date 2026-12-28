import type { PrintBatch } from '@/types/catalog';
import { formatSerialSequence, tryParseSerialSequence, type SerialSchemaLike } from '@/utils/serial-range';

export interface ReceiptLineSuggestion {
  quantity: string;
  serialFrom: string;
  serialTo: string;
}

function serialsPerUnit(batch: PrintBatch): number | null {
  const perUnit = (batch.receiving?.total ?? 0) / batch.quantity;
  return Number.isInteger(perUnit) && perUnit > 0 ? perUnit : null;
}

export function suggestQuantityLine(batch: PrintBatch): ReceiptLineSuggestion {
  const remaining = batch.receiving ? batch.receiving.total - batch.receiving.received : batch.quantity;
  return { quantity: remaining > 0 ? String(remaining) : '', serialFrom: '', serialTo: '' };
}

export function suggestSerialLine(batch: PrintBatch, usedSerialFroms: readonly string[]): ReceiptLineSuggestion {
  const next = batch.receiving?.remainingSerials.find((span) => !usedSerialFroms.includes(span.serialFrom));
  if (!next) return { quantity: '', serialFrom: '', serialTo: '' };
  const units = next.count / (serialsPerUnit(batch) ?? NaN);
  return {
    quantity: Number.isInteger(units) ? String(units) : '',
    serialFrom: next.serialFrom,
    serialTo: next.serialTo,
  };
}

export function suggestSerialTo(
  batch: PrintBatch,
  schema: SerialSchemaLike,
  serialFrom: string,
  quantity: string,
): string {
  const perUnit = serialsPerUnit(batch);
  const from = tryParseSerialSequence(serialFrom.trim(), schema);
  const units = Number(quantity);
  if (perUnit === null || from === null || !Number.isInteger(units) || units <= 0) return '';

  const to = from + units * perUnit - 1;
  const fits = batch.receiving?.remainingSerials.some((span) => {
    const spanFrom = tryParseSerialSequence(span.serialFrom, schema);
    const spanTo = tryParseSerialSequence(span.serialTo, schema);
    return spanFrom !== null && spanTo !== null && spanFrom <= from && to <= spanTo;
  });
  return fits ? formatSerialSequence(to, schema) : '';
}
