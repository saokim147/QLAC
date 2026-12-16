import { z } from 'zod';
import {
  idValue,
  isoDateText,
  optionalPositiveIntText,
  positiveIntText,
  requiredText,
} from './form-field';

/**
 * Certificate template sheet, split by form section and merged (BMI schema convention).
 * Mirrors QLAC.Server/Modules/Catalog/Commands/CreateCertificateTemplate.cs rules that
 * are decidable without a database round-trip.
 */

export const templateIdentitySchema = z.object({
  code: requiredText('Vui lòng nhập mã mẫu ấn chỉ.'),
  version: positiveIntText('Phiên bản phải là số nguyên lớn hơn 0.'),
  name: requiredText('Vui lòng nhập tên mẫu ấn chỉ.'),
});

export const templateIssuanceSchema = z.object({
  promulgationDecision: requiredText('Vui lòng nhập quyết định ban hành.'),
  approvedAt: isoDateText('Vui lòng chọn ngày duyệt.'),
  approvedBy: z.string(),
});

export const templateClassificationSchema = z.object({
  lineOfBusiness: z.string(),
  insuredObject: z.string(),
  insuranceProductRef: optionalPositiveIntText('Mã SP tham chiếu phải là số nguyên dương.'),
});

export const templateUnitsSchema = z.object({
  distributionUnitId: idValue('Vui lòng chọn đơn vị phân phối.'),
  managementUnitId: idValue('Vui lòng chọn đơn vị quản lý.'),
});

export const templateScopeSchema = z.object({
  ownershipScope: z.enum(['HQ_SHARED', 'BRANCH_LOCKED'], {
    message: 'Vui lòng chọn phạm vi sở hữu.',
  }),
  ownerUnitId: z.string(),
});

export const templateTrackingSchema = z.object({
  trackingMode: z.enum(['SERIALIZED', 'QUANTITY'], { message: 'Vui lòng chọn cách theo dõi.' }),
  serialSchemaId: z.string(),
  plyCount: positiveIntText('Số liên phải là số nguyên lớn hơn 0.'),
  contentMode: z.enum(['WITH_CONTENT', 'BLANK'], { message: 'Vui lòng chọn kiểu nội dung.' }),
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
        message: 'Mẫu khóa theo đơn vị phải chọn đơn vị sở hữu.',
      });
    }
    if (data.trackingMode === 'SERIALIZED' && data.serialSchemaId.trim() === '') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['serialSchemaId'],
        message: 'Mẫu quản lý theo seri phải chọn Serial Schema.',
      });
    }
  });

export type TemplateFormValues = z.infer<typeof templateFormSchema>;
