import type { SerialSchemaRef } from './reference-data';

export type SerialSchemaLike = Pick<SerialSchemaRef, 'prefix' | 'suffix' | 'sequenceLength'>;

export interface ParsedSerialRange {
  serialFrom: string;
  serialTo: string;
  seqFrom: number;
  seqTo: number;
  serialCount: number;
}

export interface DivisibilityCheck {
  valid: boolean;
  serialCount: number;
  sheetsPerUnit: number | null;
  reason: string | null;
}

/**
 * Mirrors QLAC.Server/Modules/Catalog/SerialNumberCodec.cs:
 * Exact prefix + exact sequenceLength ASCII digits (1..18) + exact suffix.
 */
export function tryParseSerialSequence(
  serial: string | null | undefined,
  schema: SerialSchemaLike,
): number | null {
  if (serial == null) return null;
  const prefix = schema.prefix ?? '';
  const suffix = schema.suffix ?? '';
  const len = schema.sequenceLength;

  if (!Number.isInteger(len) || len <= 0 || len > 18) return null;
  if (serial.length - prefix.length - suffix.length !== len) return null;
  if (!serial.startsWith(prefix) || !serial.endsWith(suffix)) return null;

  const digits = serial.slice(prefix.length, prefix.length + len);
  for (let i = 0; i < digits.length; i++) {
    const code = digits.charCodeAt(i);
    if (code < 48 || code > 57) return null;
  }

  const seq = Number(digits);
  if (!Number.isSafeInteger(seq)) return null;
  return seq;
}

export function matchesSerialSchema(
  serial: string | null | undefined,
  schema: SerialSchemaLike,
): boolean {
  return tryParseSerialSequence(serial, schema) !== null;
}

export function formatSerialSequence(sequence: number, schema: SerialSchemaLike): string {
  const len = schema.sequenceLength;
  if (!Number.isInteger(sequence) || sequence < 0 || !Number.isInteger(len) || len <= 0 || len > 18) {
    throw new RangeError('Sequence cannot be formatted with the given serial schema.');
  }
  const digits = String(sequence);
  if (digits.length > len) {
    throw new RangeError('Sequence exceeds the serial schema width.');
  }
  return `${schema.prefix ?? ''}${digits.padStart(len, '0')}${schema.suffix ?? ''}`;
}

export function parseSerialRange(
  serialFrom: string | null | undefined,
  serialTo: string | null | undefined,
  schema: SerialSchemaLike,
): { ok: true; value: ParsedSerialRange } | { ok: false; error: string } {
  const from = serialFrom?.trim() ?? '';
  const to = serialTo?.trim() ?? '';
  if (!from || !to) {
    return { ok: false, error: 'Vui lòng nhập đầy đủ Từ seri và Đến seri.' };
  }

  const seqFrom = tryParseSerialSequence(from, schema);
  if (seqFrom === null) {
    return {
      ok: false,
      error: `Từ seri "${from}" không đúng định dạng mẫu (${describeSerialPattern(schema)}).`,
    };
  }

  const seqTo = tryParseSerialSequence(to, schema);
  if (seqTo === null) {
    return {
      ok: false,
      error: `Đến seri "${to}" không đúng định dạng mẫu (${describeSerialPattern(schema)}).`,
    };
  }

  if (seqFrom > seqTo) {
    return { ok: false, error: 'Từ seri không được lớn hơn Đến seri.' };
  }

  return {
    ok: true,
    value: {
      serialFrom: from,
      serialTo: to,
      seqFrom,
      seqTo,
      serialCount: seqTo - seqFrom + 1,
    },
  };
}

export function checkSerialDivisibility(serialCount: number, quantity: number): DivisibilityCheck {
  if (!Number.isInteger(quantity) || quantity <= 0) {
    return {
      valid: false,
      serialCount,
      sheetsPerUnit: null,
      reason: 'Số lượng phải lớn hơn 0.',
    };
  }
  if (serialCount < quantity) {
    return {
      valid: false,
      serialCount,
      sheetsPerUnit: null,
      reason: `Số seri (${serialCount}) nhỏ hơn số lượng (${quantity}).`,
    };
  }
  if (serialCount % quantity !== 0) {
    return {
      valid: false,
      serialCount,
      sheetsPerUnit: null,
      reason: `Số seri (${serialCount}) phải chia hết cho số lượng (${quantity}).`,
    };
  }
  return {
    valid: true,
    serialCount,
    sheetsPerUnit: serialCount / quantity,
    reason: null,
  };
}

export function isSerialWithinRange(
  query: string,
  serialFrom: string,
  serialTo: string,
  schema?: SerialSchemaLike,
): boolean {
  const trimmed = query.trim();
  if (!trimmed) return true;

  if (schema) {
    const qSeq = tryParseSerialSequence(trimmed, schema);
    const fromSeq = tryParseSerialSequence(serialFrom, schema);
    const toSeq = tryParseSerialSequence(serialTo, schema);
    if (qSeq !== null && fromSeq !== null && toSeq !== null) {
      return qSeq >= fromSeq && qSeq <= toSeq;
    }
  }

  // Fallback for same-length fixed-width serials (ordinal === numeric order)
  if (trimmed.length === serialFrom.length && trimmed.length === serialTo.length) {
    return trimmed >= serialFrom && trimmed <= serialTo;
  }

  return (
    serialFrom.toLowerCase().includes(trimmed.toLowerCase()) ||
    serialTo.toLowerCase().includes(trimmed.toLowerCase())
  );
}

export function describeSerialPattern(schema: SerialSchemaLike): string {
  const prefix = schema.prefix ?? '';
  const suffix = schema.suffix ?? '';
  const min = formatSerialSequence(1, schema);
  return `${prefix}${'0'.repeat(schema.sequenceLength)}${suffix} (VD: ${min})`;
}

/**
 * Splits a comma/semicolon/newline-separated multi-range expression into validated ranges.
 * Supports:
 * - "250000001-250000010, 250000021-250000030"
 * - "OTO-000001/25..OTO-000010/25, OTO-000021/25..OTO-000030/25"
 * - "OTO-000001/25-OTO-000010/25" (handles hyphens inside prefix/suffix by splitting at exact schema length)
 * - Single serial "250000005" (treated as from === to)
 */
export function splitMultiSerialRanges(
  input: string,
  schema: SerialSchemaLike,
): { ok: true; ranges: ParsedSerialRange[] } | { ok: false; error: string } {
  const rawTokens = input
    .split(/[,;\n]+/)
    .map((part) => part.trim())
    .filter(Boolean);

  if (rawTokens.length === 0) {
    return { ok: false, error: 'Vui lòng nhập ít nhất một dải seri.' };
  }

  const expectedLength = (schema.prefix ?? '').length + schema.sequenceLength + (schema.suffix ?? '').length;
  const ranges: ParsedSerialRange[] = [];

  for (const token of rawTokens) {
    let fromRaw: string;
    let toRaw: string;

    if (token.includes('..')) {
      const parts = token.split('..').map((p) => p.trim());
      if (parts.length !== 2) {
        return { ok: false, error: `Dải "${token}" không hợp lệ.` };
      }
      [fromRaw, toRaw] = parts;
    } else if (token.length === expectedLength && matchesSerialSchema(token, schema)) {
      fromRaw = token;
      toRaw = token;
    } else if (token.length > expectedLength) {
      // Schema-aware split: left operand has exact expectedLength, followed by optional whitespace + "-" + optional whitespace + right operand
      const left = token.slice(0, expectedLength);
      const rest = token.slice(expectedLength).trim();
      if (!rest.startsWith('-')) {
        return { ok: false, error: `Dải "${token}" không đúng cú pháp (dùng "A-B" hoặc "A..B").` };
      }
      fromRaw = left;
      toRaw = rest.slice(1).trim();
    } else {
      return {
        ok: false,
        error: `Dải "${token}" không khớp định dạng ${describeSerialPattern(schema)}.`,
      };
    }

    const parsed = parseSerialRange(fromRaw, toRaw, schema);
    if (!parsed.ok) {
      return { ok: false, error: parsed.error };
    }
    ranges.push(parsed.value);
  }

  return { ok: true, ranges };
}
