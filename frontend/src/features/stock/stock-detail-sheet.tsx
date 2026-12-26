import { DetailField, DetailSection, DetailSheet } from '@/components/shared/detail-sheet';
import { StatusBadge } from '@/components/shared/status-badge';
import { useTranslate } from '@/i18n/translate';
import { getCustodianShortLabel, getPackagingUnitName } from '@/reference-data';
import type { PublicationTemplate } from '@/types/catalog';
import type { QuantityBalance, SerialHolding } from '@/types/custody';
import { formatNumber } from '@/utils/format';

function TemplateSection({ template }: { template: PublicationTemplate | undefined }) {
  const tr = useTranslate();
  if (!template) return null;

  return (
    <DetailSection title={tr('Mẫu ấn chỉ')}>
      <dl>
        <DetailField label={tr('Mã mẫu')}>
          <span className="font-medium">{template.code}</span> v{template.version}
        </DetailField>
        <DetailField label={tr('Tên mẫu')}>{template.name}</DetailField>
        <DetailField label={tr('Nghiệp vụ')}>{template.lineOfBusiness || '—'}</DetailField>
        <DetailField label={tr('Đối tượng')}>{template.insuredObject || '—'}</DetailField>
        <DetailField label={tr('Số liên')}>{formatNumber(template.certificateDetail?.plyCount)}</DetailField>
        <DetailField label={tr('QĐ ban hành')}>{template.promulgationDecision ?? '—'}</DetailField>
      </dl>
    </DetailSection>
  );
}

interface HoldingDetailSheetProps {
  holding: SerialHolding;
  template: PublicationTemplate | undefined;
  lock: string;
  onClose: () => void;
}

export function HoldingDetailSheet({ holding, template, lock, onClose }: HoldingDetailSheetProps) {
  const tr = useTranslate();

  return (
    <DetailSheet
      title={
        <>
          {tr('Dải seri')}{' '}
          <span className="font-mono">
            {holding.serialFrom} → {holding.serialTo}
          </span>
        </>
      }
      description={getCustodianShortLabel(holding.custodianId)}
      onClose={onClose}
    >
      <dl data-testid="holding-detail">
        <DetailField label={tr('Trạng thái')}>
          <StatusBadge status={holding.status} />
        </DetailField>
        <DetailField label={tr('Đơn vị')}>{getCustodianShortLabel(holding.custodianId)}</DetailField>
        <DetailField label={tr('Từ seri')}>
          <span className="font-mono">{holding.serialFrom}</span>
        </DetailField>
        <DetailField label={tr('Đến seri')}>
          <span className="font-mono">{holding.serialTo}</span>
        </DetailField>
        <DetailField label={tr('Số lượng tờ')}>{formatNumber(holding.seqTo - holding.seqFrom + 1)}</DetailField>
        <DetailField label={tr('Khóa bởi phiếu')}>{lock || '—'}</DetailField>
      </dl>
      <TemplateSection template={template} />
    </DetailSheet>
  );
}

interface BalanceDetailSheetProps {
  balance: QuantityBalance;
  template: PublicationTemplate | undefined;
  onClose: () => void;
}

export function BalanceDetailSheet({ balance, template, onClose }: BalanceDetailSheetProps) {
  const tr = useTranslate();

  return (
    <DetailSheet
      title={template?.code ?? `#${balance.templateId}`}
      description={getCustodianShortLabel(balance.custodianId)}
      onClose={onClose}
    >
      <dl data-testid="balance-detail">
        <DetailField label={tr('Đơn vị')}>{getCustodianShortLabel(balance.custodianId)}</DetailField>
        <DetailField label={tr('Đơn vị quản lý')}>{getPackagingUnitName(balance.managementUnitId)}</DetailField>
        <DetailField label={tr('Khả dụng')}>{formatNumber(balance.availableQuantity)}</DetailField>
        <DetailField label={tr('Đang giao nhận')}>{formatNumber(balance.inTransitQuantity)}</DetailField>
        <DetailField label={tr('Tổng cộng')}>
          {formatNumber(balance.availableQuantity + balance.inTransitQuantity)}
        </DetailField>
        <DetailField label={tr('Đã phát hành')}>{formatNumber(balance.issuedQuantity)}</DetailField>
      </dl>
      <TemplateSection template={template} />
    </DetailSheet>
  );
}
