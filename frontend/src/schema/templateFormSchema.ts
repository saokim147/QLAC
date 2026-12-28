import { z } from 'zod';
import {
  idValue,
  isoDateText,
  optionalPositiveIntText,
  positiveIntText,
  requiredText,
} from './form-field';
import { translate, messageKey } from '@/i18n/translate';

export const templateIdentitySchema = z.object({
  code: requiredText('Nhập mã mẫu.'),
  version: positiveIntText('Nhập số nguyên từ 1 trở lên.'),
  name: requiredText('Nhập tên mẫu.'),
});

export const templateIssuanceSchema = z.object({
  promulgationDecision: requiredText('Nhập số QĐ.'),
  approvedAt: isoDateText('Chọn ngày duyệt.'),
  approvedBy: z.string(),
});

export const templateClassificationSchema = z.object({
  lineOfBusiness: z.string(),
  insuredObject: z.string(),
  insuranceProductRef: optionalPositiveIntText('Nhập số nguyên từ 1 trở lên.'),
});

export const templateUnitsSchema = z.object({
  distributionUnitId: idValue('Chọn đơn vị phân phối.'),
  managementUnitId: idValue('Chọn đơn vị quản lý.'),
});

export const templateScopeSchema = z.object({
  ownershipScope: z.enum(['HQ_SHARED', 'BRANCH_LOCKED'], {
    message: messageKey('Chọn phạm vi.'),
  }),
  ownerUnitId: z.string(),
});

export const templateTrackingSchema = z.object({
  trackingMode: z.enum(['SERIALIZED', 'QUANTITY'], { message: messageKey('Chọn cách theo dõi.') }),
  serialSchemaId: z.string(),
  plyCount: positiveIntText('Nhập số nguyên từ 1 trở lên.'),
  contentMode: z.enum(['WITH_CONTENT', 'BLANK'], { message: messageKey('Chọn nội dung.') }),
  replacesTemplateId: z.string(),
});

export const templateFormSchema = templateIdentitySchema
  .merge(templateIssuanceSchema)
  .merge(templateClassificationSchema)
  .merge(templateUnitsSchema)
  .merge(templateScopeSchema)
  .merge(templateTrackingSchema)
  .superRefine((data, ctx) => {
    if (data.ownershipScope === 'BRANCH_LOCKED' && data.ownerUnitId.trim() === '') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['ownerUnitId'],
        message: translate('Chọn đơn vị sở hữu.'),
      });
    }
    if (data.trackingMode === 'SERIALIZED' && data.serialSchemaId.trim() === '') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['serialSchemaId'],
        message: translate('Chọn Serial Schema.'),
      });
    }
  });

export type TemplateFormValues = z.infer<typeof templateFormSchema>;
