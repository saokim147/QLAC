import type {
  HoldingStatus,
  IssuanceSource,
  TemporaryDeclaration,
  TemporaryDeclarationStatus,
} from '@/types/custody';
import type { PlainMessageKey } from '@/i18n/translate';

export const ISSUANCE_SOURCE_LABELS: Record<IssuanceSource, PlainMessageKey> = {
  PHONE: 'Điện thoại',
  FAX: 'Fax',
  QUICK_REPORT: 'Báo cáo nhanh',
};

export const DECLARATION_STATUS_LABELS: Record<TemporaryDeclarationStatus, PlainMessageKey> = {
  RECORDED: 'Đã khai báo',
  CANCELLED: 'Đã hủy',
};

export const HOLDING_STATUS_LABELS: Record<HoldingStatus, PlainMessageKey> = {
  AVAILABLE: 'Khả dụng',
  IN_TRANSIT: 'Đang giao nhận',
  WITH_AGENT: 'Đại lý đang giữ',
  ISSUED: 'Đã phát hành',
  LOST: 'Mất',
  DAMAGED: 'Hỏng',
};

export interface DeclarationPrefill {
  holderCustodianId: number;
  retailAgentId: number | null;
  templateId: number;
  serial: string;
}

export function canCancelDeclaration(declaration: TemporaryDeclaration, custodianId: number): boolean {
  return declaration.status === 'RECORDED' && declaration.declaringCustodianId === custodianId;
}

export function describeSerials(line: { serialFrom: string | null; serialTo: string | null }): string {
  if (!line.serialFrom) return '';
  return line.serialFrom === line.serialTo ? line.serialFrom : `${line.serialFrom} → ${line.serialTo}`;
}
