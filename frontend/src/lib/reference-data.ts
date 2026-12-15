export interface PackagingUnitRef {
  id: number;
  name: string;
}

export interface SerialSchemaRef {
  id: number;
  kind: 'PLAIN' | 'PREFIXED' | 'EAN13';
  prefix: string | null;
  suffix: string | null;
  sequenceLength: number;
  barcodeType: string | null;
  hasVoluntarySerial: boolean;
  voluntaryPrefix: string | null;
  example: string;
}

export interface PrinterRef {
  id: number;
  name: string;
  taxCode: string;
  address: string;
  businessLine: string;
}

export interface CustodianRef {
  id: number;
  label: string;
  shortLabel: string;
  tier: string;
  defaultUser: string;
}

export const PACKAGING_UNITS: readonly PackagingUnitRef[] = [
  { id: 1, name: 'Quyển' },
  { id: 2, name: 'Tập' },
  { id: 3, name: 'Tờ' },
  { id: 4, name: 'Thùng' },
  { id: 5, name: 'Thẻ' },
] as const;

export const SERIAL_SCHEMAS: readonly SerialSchemaRef[] = [
  {
    id: 1,
    kind: 'PLAIN',
    prefix: '25',
    suffix: null,
    sequenceLength: 7,
    barcodeType: null,
    hasVoluntarySerial: false,
    voluntaryPrefix: null,
    example: '250000001',
  },
  {
    id: 2,
    kind: 'PREFIXED',
    prefix: 'OTO-',
    suffix: '/25',
    sequenceLength: 6,
    barcodeType: null,
    hasVoluntarySerial: true,
    voluntaryPrefix: 'H3A/25',
    example: 'OTO-000001/25',
  },
  {
    id: 3,
    kind: 'PLAIN',
    prefix: null,
    suffix: null,
    sequenceLength: 6,
    barcodeType: null,
    hasVoluntarySerial: false,
    voluntaryPrefix: null,
    example: '000001',
  },
  {
    id: 4,
    kind: 'PREFIXED',
    prefix: null,
    suffix: '/IE 15',
    sequenceLength: 6,
    barcodeType: null,
    hasVoluntarySerial: false,
    voluntaryPrefix: null,
    example: '000001/IE 15',
  },
  {
    id: 5,
    kind: 'EAN13',
    prefix: '8934081',
    suffix: null,
    sequenceLength: 6,
    barcodeType: 'EAN13',
    hasVoluntarySerial: true,
    voluntaryPrefix: 'H2A/25',
    example: '8934081000001',
  },
  {
    id: 6,
    kind: 'PREFIXED',
    prefix: 'AC-',
    suffix: null,
    sequenceLength: 5,
    barcodeType: null,
    hasVoluntarySerial: false,
    voluntaryPrefix: null,
    example: 'AC-00001',
  },
  {
    id: 7,
    kind: 'PREFIXED',
    prefix: 'BM-',
    suffix: null,
    sequenceLength: 5,
    barcodeType: null,
    hasVoluntarySerial: false,
    voluntaryPrefix: null,
    example: 'BM-00001',
  },
] as const;

export const PRINTERS: readonly PrinterRef[] = [
  {
    id: 1,
    name: 'Công ty CP In Tài Chính',
    taxCode: '0301234567',
    address: 'TP. Hồ Chí Minh',
    businessLine: 'In ấn chỉ bảo hiểm & hóa đơn',
  },
  {
    id: 2,
    name: 'Xí nghiệp In Tổng hợp Bảo Minh Đối tác',
    taxCode: '0307654321',
    address: 'TP. Hồ Chí Minh',
    businessLine: 'In ấn phẩm văn phòng',
  },
  {
    id: 3,
    name: 'Công ty TNHH In Ấn Miền Tây',
    taxCode: '1600987654',
    address: 'An Giang',
    businessLine: 'In biểu mẫu chi nhánh',
  },
] as const;

export const CUSTODIANS: readonly CustodianRef[] = [
  {
    id: 1,
    label: 'Tổng Công ty — Kho Trụ sở chính (TSC)',
    shortLabel: 'Kho TSC (#1)',
    tier: 'Kho Trụ sở chính',
    defaultUser: 'kt.tsc',
  },
  {
    id: 2,
    label: 'Bảo Minh An Giang — Kho Đơn vị',
    shortLabel: 'BM An Giang (#2)',
    tier: 'Kho Công ty thành viên',
    defaultUser: 'qldl.angiang',
  },
  {
    id: 3,
    label: 'Bảo Minh Bình Dương — Kho Đơn vị',
    shortLabel: 'BM Bình Dương (#3)',
    tier: 'Kho Công ty thành viên',
    defaultUser: 'qldl.binhduong',
  },
  {
    id: 4,
    label: 'Bảo Minh Vũng Tàu — Kho Đơn vị',
    shortLabel: 'BM Vũng Tàu (#4)',
    tier: 'Kho Công ty thành viên',
    defaultUser: 'qldl.vungtau',
  },
  {
    id: 101,
    label: 'Phòng Khai thác 01 (BM An Giang)',
    shortLabel: 'PKT 01 — An Giang (#101)',
    tier: 'Phòng Khai thác',
    defaultUser: 'pkt01.angiang',
  },
  {
    id: 102,
    label: 'Phòng Khai thác 02 (BM Bình Dương)',
    shortLabel: 'PKT 02 — Bình Dương (#102)',
    tier: 'Phòng Khai thác',
    defaultUser: 'pkt02.binhduong',
  },
  {
    id: 201,
    label: 'Khai thác viên Nguyễn Văn A',
    shortLabel: 'KTV Nguyễn Văn A (#201)',
    tier: 'Khai thác viên',
    defaultUser: 'ktv.nguyenvana',
  },
] as const;

export function getPackagingUnitName(id: number | null | undefined): string {
  if (id == null) return '—';
  return PACKAGING_UNITS.find((u) => u.id === id)?.name ?? `ĐV #${id}`;
}

export function getSerialSchema(id: number | null | undefined): SerialSchemaRef | undefined {
  if (id == null) return undefined;
  return SERIAL_SCHEMAS.find((s) => s.id === id);
}

export function getSerialSchemaLabel(schema: SerialSchemaRef): string {
  return `#${schema.id} ${schema.kind} (${schema.example})`;
}

export function getPrinterName(id: number | null | undefined): string {
  if (id == null) return '—';
  return PRINTERS.find((p) => p.id === id)?.name ?? `Nhà in #${id}`;
}

export function getCustodianLabel(id: number | null | undefined): string {
  if (id == null) return '—';
  return CUSTODIANS.find((c) => c.id === id)?.label ?? `Đơn vị #${id}`;
}

export function getCustodianShortLabel(id: number | null | undefined): string {
  if (id == null) return '—';
  return CUSTODIANS.find((c) => c.id === id)?.shortLabel ?? `Đơn vị #${id}`;
}

export function toIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function todayIsoDate(): string {
  return toIsoDate(new Date());
}

/** Parses `YYYY-MM-DD` into a local-midnight Date (UTC parsing shifts the day in some time zones). */
export function parseIsoDate(value: string): Date | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return undefined;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

export function formatNumber(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return '—';
  return new Intl.NumberFormat('vi-VN').format(value);
}

export function formatCurrency(value: number | null | undefined, currency = 'VND'): string {
  if (value == null || Number.isNaN(value)) return '—';
  return `${new Intl.NumberFormat('vi-VN').format(value)} ${currency}`;
}
