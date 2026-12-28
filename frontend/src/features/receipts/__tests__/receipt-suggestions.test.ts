import { describe, expect, it } from 'vitest';
import {
  suggestQuantityLine,
  suggestSerialLine,
  suggestSerialTo,
} from '@/features/receipts/receipt-suggestions';
import type { PrintBatch, PrintBatchReceiving } from '@/types/catalog';

const schema = { prefix: 'AC-', suffix: null, sequenceLength: 5 };

function batch(receiving: Partial<PrintBatchReceiving>, quantity = 20): PrintBatch {
  return {
    id: 1,
    templateId: 6,
    printerId: 1,
    printedOn: '2026-01-01',
    quantity,
    quantityUnitId: 1,
    unitCost: 0,
    currency: 'VND',
    serialFrom: 'AC-00001',
    serialTo: 'AC-00200',
    status: 'COMPLETED',
    receiving: { status: 'PARTIALLY_RECEIVED', received: 0, total: 200, remainingSerials: [], ...receiving },
  };
}

const partial = batch({
  received: 100,
  remainingSerials: [
    { serialFrom: 'AC-00051', serialTo: 'AC-00100', count: 50 },
    { serialFrom: 'AC-00151', serialTo: 'AC-00200', count: 50 },
  ],
});

describe('receipt suggestions', () => {
  it('fills the first range still to receive', () => {
    expect(suggestSerialLine(partial, [])).toEqual({ quantity: '5', serialFrom: 'AC-00051', serialTo: 'AC-00100' });
  });

  it('moves on to the next range when another line already uses the first', () => {
    expect(suggestSerialLine(partial, ['AC-00051']).serialFrom).toBe('AC-00151');
    expect(suggestSerialLine(partial, ['AC-00051', 'AC-00151'])).toEqual({ quantity: '', serialFrom: '', serialTo: '' });
  });

  it('leaves the quantity blank when the range is not a whole number of units', () => {
    const broken = batch({ remainingSerials: [{ serialFrom: 'AC-00001', serialTo: 'AC-00015', count: 15 }] });
    expect(suggestSerialLine(broken, []).quantity).toBe('');
  });

  it('fills the quantity still to receive', () => {
    expect(suggestQuantityLine(batch({ received: 30, total: 100 }, 100)).quantity).toBe('70');
  });

  it('works out the last serial from the first serial and the quantity', () => {
    expect(suggestSerialTo(partial, schema, 'AC-00051', '2')).toBe('AC-00070');
    expect(suggestSerialTo(partial, schema, 'AC-00061', '4')).toBe('AC-00100');
  });

  it.each([
    ['the range runs into received serials', 'AC-00051', '6'],
    ['the quantity is blank', 'AC-00051', ''],
    ['the first serial is not valid', 'AC-51', '2'],
  ])('suggests nothing when %s', (_, serialFrom, quantity) => {
    expect(suggestSerialTo(partial, schema, serialFrom, quantity)).toBe('');
  });
});
