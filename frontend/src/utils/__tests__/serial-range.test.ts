import { describe, expect, it } from 'vitest';
import { SERIAL_SCHEMAS } from '@/reference-data';
import {
  checkSerialDivisibility,
  formatSerialSequence,
  isSerialWithinRange,
  matchesSerialSchema,
  parseSerialRange,
  splitMultiSerialRanges,
  tryParseSerialSequence,
} from '../serial-range';

const [schemaPlain25, schemaOto, schemaPlain6, schemaIe15, schemaEan13, schemaAc, schemaBm] =
  SERIAL_SCHEMAS;

describe('serial-range (SerialNumberCodec.cs parity)', () => {
  it('parses and formats every seeded serial schema kind accurately', () => {
    expect(tryParseSerialSequence('250000001', schemaPlain25)).toBe(1);
    expect(tryParseSerialSequence('250020000', schemaPlain25)).toBe(20000);
    expect(formatSerialSequence(1, schemaPlain25)).toBe('250000001');

    expect(tryParseSerialSequence('OTO-000001/25', schemaOto)).toBe(1);
    expect(formatSerialSequence(42, schemaOto)).toBe('OTO-000042/25');

    expect(tryParseSerialSequence('000800', schemaPlain6)).toBe(800);
    expect(formatSerialSequence(800, schemaPlain6)).toBe('000800');

    expect(tryParseSerialSequence('000123/IE 15', schemaIe15)).toBe(123);
    expect(formatSerialSequence(123, schemaIe15)).toBe('000123/IE 15');

    expect(tryParseSerialSequence('8934081000001', schemaEan13)).toBe(1);
    expect(formatSerialSequence(999, schemaEan13)).toBe('8934081000999');

    expect(tryParseSerialSequence('AC-00100', schemaAc)).toBe(100);
    expect(formatSerialSequence(100, schemaAc)).toBe('AC-00100');

    expect(tryParseSerialSequence('BM-00050', schemaBm)).toBe(50);
    expect(formatSerialSequence(50, schemaBm)).toBe('BM-00050');

    // Catches schemas added later: every example is the first serial of its schema
    for (const schema of SERIAL_SCHEMAS) {
      expect(tryParseSerialSequence(schema.example, schema)).toBe(1);
      expect(formatSerialSequence(1, schema)).toBe(schema.example);
    }
  });

  it('rejects wrong width, prefix/suffix mismatches, non-digits, and reversed bounds', () => {
    expect(matchesSerialSchema('25000001', schemaPlain25)).toBe(false); // 6 digits instead of 7
    expect(matchesSerialSchema('2500000001', schemaPlain25)).toBe(false); // 8 digits instead of 7
    expect(matchesSerialSchema('260000001', schemaPlain25)).toBe(false); // wrong prefix
    expect(matchesSerialSchema('OTO-000001/26', schemaOto)).toBe(false); // wrong suffix
    expect(matchesSerialSchema('25000000A', schemaPlain25)).toBe(false); // non-digit
    expect(matchesSerialSchema('000001/IE15', schemaIe15)).toBe(false); // missing space in suffix

    const reversed = parseSerialRange('250000020', '250000010', schemaPlain25);
    expect(reversed.ok).toBe(false);
  });

  it('validates serialCount divisibility by quantity', () => {
    expect(checkSerialDivisibility(2000, 200)).toEqual({
      valid: true,
      serialCount: 2000,
      sheetsPerUnit: 10,
      reason: null,
    });

    const remainder = checkSerialDivisibility(25, 2);
    expect(remainder.valid).toBe(false);
    expect(remainder.sheetsPerUnit).toBeNull();

    const tooFew = checkSerialDivisibility(5, 10);
    expect(tooFew.valid).toBe(false);

    const badQty = checkSerialDivisibility(10, 0);
    expect(badQty.valid).toBe(false);
  });

  it('checks serial containment inside a holding range', () => {
    expect(isSerialWithinRange('250000150', '250000101', '250000300', schemaPlain25)).toBe(true);
    expect(isSerialWithinRange('250000101', '250000101', '250000300', schemaPlain25)).toBe(true);
    expect(isSerialWithinRange('250000300', '250000101', '250000300', schemaPlain25)).toBe(true);
    expect(isSerialWithinRange('250000100', '250000101', '250000300', schemaPlain25)).toBe(false);
    expect(isSerialWithinRange('250000301', '250000101', '250000300', schemaPlain25)).toBe(false);
  });

  it('splits multi-range expressions including hyphenated prefixes without breaking on prefix hyphens', () => {
    const plain = splitMultiSerialRanges('250000001-250000010, 250000021-250000030', schemaPlain25);
    expect(plain.ok).toBe(true);
    if (plain.ok) {
      expect(plain.ranges).toHaveLength(2);
      expect(plain.ranges[0]).toMatchObject({
        serialFrom: '250000001',
        serialTo: '250000010',
        serialCount: 10,
      });
      expect(plain.ranges[1]).toMatchObject({
        serialFrom: '250000021',
        serialTo: '250000030',
        serialCount: 10,
      });
    }

    const otoDots = splitMultiSerialRanges(
      'OTO-000001/25..OTO-000010/25, OTO-000021/25..OTO-000030/25',
      schemaOto,
    );
    expect(otoDots.ok).toBe(true);
    if (otoDots.ok) {
      expect(otoDots.ranges).toHaveLength(2);
      expect(otoDots.ranges[0].serialFrom).toBe('OTO-000001/25');
      expect(otoDots.ranges[0].serialTo).toBe('OTO-000010/25');
    }

    const otoHyphen = splitMultiSerialRanges(
      'OTO-000001/25-OTO-000010/25, AC-00001',
      schemaOto,
    );
    expect(otoHyphen.ok).toBe(false); // second token mismatches OTO schema

    const acHyphen = splitMultiSerialRanges('AC-00001-AC-00010, AC-00025', schemaAc);
    expect(acHyphen.ok).toBe(true);
    if (acHyphen.ok) {
      expect(acHyphen.ranges).toHaveLength(2);
      expect(acHyphen.ranges[0]).toMatchObject({
        serialFrom: 'AC-00001',
        serialTo: 'AC-00010',
        serialCount: 10,
      });
      expect(acHyphen.ranges[1]).toMatchObject({
        serialFrom: 'AC-00025',
        serialTo: 'AC-00025',
        serialCount: 1,
      });
    }
  });
});
