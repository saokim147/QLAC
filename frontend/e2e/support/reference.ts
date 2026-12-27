import {
  CUSTODIANS,
  PACKAGING_UNITS,
  PRINTERS,
  SERIAL_SCHEMAS,
  type CustodianRef,
} from '../../src/reference-data';

function only<T>(rows: readonly T[], matches: (row: T) => boolean, what: string): T {
  const found = rows.filter(matches);
  if (found.length !== 1) throw new Error(`Expected one ${what} in the reference data, found ${found.length}`);
  return found[0];
}

const unitNamed = (name: string): CustodianRef =>
  only(CUSTODIANS, (unit) => unit.shortLabel.startsWith(name), `unit "${name}"`);

export const HEADQUARTERS = only(CUSTODIANS, (unit) => unit.parentId === null, 'headquarters');
export const AN_GIANG = unitNamed('BM An Giang');
export const BINH_DUONG = unitNamed('BM Bình Dương');
export const VUNG_TAU = unitNamed('BM Vũng Tàu');
export const AN_GIANG_DEPARTMENT = unitNamed('PKT 01');
export const BINH_DUONG_DEPARTMENT = unitNamed('PKT 02');
export const ALL_UNIT_IDS = CUSTODIANS.map((unit) => unit.id);

export const BOOK = only(PACKAGING_UNITS, (unit) => unit.name === 'Quyển', 'packaging unit "Quyển"');
export const SHEET = only(PACKAGING_UNITS, (unit) => unit.name === 'Tờ', 'packaging unit "Tờ"');
export const PRINTER = PRINTERS[0];

export const serialSchema = (prefix: string) =>
  only(SERIAL_SCHEMAS, (schema) => schema.prefix === prefix, `serial schema with prefix "${prefix}"`);
