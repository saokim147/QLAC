import type { TemplateImageKind } from '@/types/catalog';
import { translate, type PlainMessageKey } from '@/i18n/translate';

export const ACCEPTED_TEMPLATE_IMAGE_MIME = 'image/png,image/jpeg,image/webp';
export const MAX_TEMPLATE_IMAGE_BYTES = 5 * 1024 * 1024;

export const TEMPLATE_IMAGE_KIND_ITEMS: ReadonlyArray<{
  value: TemplateImageKind;
  label: PlainMessageKey;
}> = [
  { value: 'FRONT', label: 'Mặt trước (FRONT)' },
  { value: 'BACK', label: 'Mặt sau (BACK)' },
  { value: 'PLY', label: 'Theo liên (PLY)' },
  { value: 'SPECIMEN', label: 'Mẫu đối chiếu / Phụ lục (SPECIMEN)' },
];

export function getTemplateImageLabel(kind: TemplateImageKind, plyNumber?: number | null): string {
  switch (kind) {
    case 'FRONT':
      return translate('Mặt trước');
    case 'BACK':
      return translate('Mặt sau');
    case 'PLY':
      return plyNumber != null ? translate('Liên {plyNumber}', { plyNumber }) : translate('Theo liên');
    case 'SPECIMEN':
      return translate('Mẫu đối chiếu');
  }
}

export function formatImageByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
