import type { PlainMessageKey } from '@/i18n/translate';
import type { ContentMode, OwnershipScope, TemplateStatus, TrackingMode } from '@/types/catalog';

export const TRACKING_MODE_LABELS: Record<TrackingMode, PlainMessageKey> = {
  SERIALIZED: 'Theo seri',
  QUANTITY: 'Theo số lượng',
};

export const CONTENT_MODE_LABELS: Record<ContentMode, PlainMessageKey> = {
  WITH_CONTENT: 'In sẵn',
  BLANK: 'Phôi trắng',
};

export const OWNERSHIP_SCOPE_LABELS: Record<OwnershipScope, PlainMessageKey> = {
  HQ_SHARED: 'Dùng chung',
  BRANCH_LOCKED: 'Chỉ đơn vị',
};

export const TEMPLATE_STATUS_LABELS: Record<TemplateStatus, PlainMessageKey> = {
  ACTIVE: 'Đang dùng',
  RETIRED: 'Đã ngưng',
};
