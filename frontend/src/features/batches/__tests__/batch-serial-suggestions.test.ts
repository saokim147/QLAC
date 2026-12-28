import { describe, expect, it } from 'vitest';
import { suggestBatchSerialFrom, suggestBatchSerialTo } from '@/features/batches/batch-serial-suggestions';
import type { PrintBatch } from '@/types/catalog';

const schema = { prefix: 'AC-', suffix: null, sequenceLength: 5 };
const BOOK = 1;
const SHEET = 3;

function batch(id: number, serialFrom: string, serialTo: string, quantity: number, quantityUnitId = BOOK): PrintBatch {
  return {
    id,
    templateId: 6,
    printerId: 1,
    printedOn: '2026-01-01',
    quantity,
    quantityUnitId,
    unitCost: 0,
    currency: 'VND',
    serialFrom,
    serialTo,
    status: 'COMPLETED',
    receiving: null,
  };
}

const printed = [batch(2, 'AC-00201', 'AC-00300', 10), batch(1, 'AC-00001', 'AC-00100', 100)];

describe('print batch serial suggestions', () => {
  it('starts at the first serial when nothing was printed', () => {
    expect(suggestBatchSerialFrom([], schema)).toBe('AC-00001');
  });

  it('starts after the highest printed serial', () => {
    expect(suggestBatchSerialFrom(printed, schema)).toBe('AC-00301');
  });

  it('suggests no first serial once the last one is printed', () => {
    expect(suggestBatchSerialFrom([batch(1, 'AC-99000', 'AC-99999', 1000)], schema)).toBe('');
  });

  it.each([
    ['100', 'AC-00100'],
    ['40', 'AC-00040'],
    ['250', 'AC-00250'],
  ])('moves the last serial with a quantity of %s', (quantity, expected) => {
    expect(suggestBatchSerialTo([], schema, 'AC-00001', quantity, String(BOOK))).toBe(expected);
  });

  it('counts as many serials per unit as the latest batch in the same unit', () => {
    expect(suggestBatchSerialTo(printed, schema, 'AC-00301', '5', String(BOOK))).toBe('AC-00350');
    expect(suggestBatchSerialTo(printed, schema, 'AC-00301', '5', String(SHEET))).toBe('AC-00305');
  });

  it.each([
    ['the range overlaps a printed batch', 'AC-00101', '11'],
    ['the range runs past the last serial', 'AC-99990', '2'],
    ['the first serial does not match the format', 'XX-00301', '5'],
    ['the quantity is blank', 'AC-00301', ''],
    ['the quantity is not a whole number', 'AC-00301', '1.5'],
  ])('suggests no last serial when %s', (_, serialFrom, quantity) => {
    expect(suggestBatchSerialTo(printed, schema, serialFrom, quantity, String(BOOK))).toBe('');
  });
});
