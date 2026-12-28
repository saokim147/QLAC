import { useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { Eye, ImagePlus, Lock, Trash2 } from 'lucide-react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { DatePicker } from '@/components/shared/date-picker';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SheetBody, SheetFooter } from '@/components/ui/sheet';
import { Spinner } from '@/components/ui/spinner';
import { getCertificateTemplate, getTemplateImageContentUrl } from '@/api/catalog';
import { ApiClientError } from '@/api/client';
import { useTranslate } from '@/i18n/translate';
import { useActionableCustodians } from '@/hooks/auth';
import {
  useCreateCertificateTemplate,
  useDeleteCertificateTemplateImage,
  useUpdateCertificateTemplate,
  useUploadCertificateTemplateImage,
} from '@/hooks/catalog';
import {
  CUSTODIANS,
  HEADQUARTERS_ID,
  PACKAGING_UNITS,
  SERIAL_SCHEMAS,
} from '@/reference-data';
import { templateFormSchema, type TemplateFormValues } from '@/schema/templateFormSchema';
import type {
  CreateCertificateTemplateRequest,
  PublicationTemplate,
  PublicationTemplateImage,
  TemplateImageKind,
} from '@/types/catalog';
import { applyServerFieldErrors } from '@/utils/form-errors';
import { cn } from '@/utils/cn';
import { todayIsoDate } from '@/utils/date';
import {
  formatImageByteSize,
  getTemplateImageLabel,
  TEMPLATE_IMAGE_KIND_ITEMS,
} from './template-image-helpers';
import { TemplateImageDropzone } from './template-image-dropzone';
import { TemplateImageViewerDialog } from './template-image-viewer-dialog';

export interface TemplateFormProps {
  onClose: () => void;
  layout: 'page' | 'sheet';
  editingTemplate: PublicationTemplate | null;
  allTemplates: PublicationTemplate[];
  templatesLoading: boolean;
  hasPrintBatches: boolean;
  hasReceivedStock: boolean;
  readOnly?: boolean;
}

function buildInitialValues(
  template: PublicationTemplate | null,
  actionableIds: readonly number[],
): TemplateFormValues {
  const editsShared = actionableIds.includes(HEADQUARTERS_ID);
  if (!template) {
    return {
      code: '',
      version: '1',
      name: '',
      promulgationDecision: '',
      approvedAt: todayIsoDate(),
      approvedBy: '',
      lineOfBusiness: '',
      insuredObject: '',
      insuranceProductRef: '',
      distributionUnitId: '1',
      managementUnitId: '3',
      ownershipScope: editsShared ? 'HQ_SHARED' : 'BRANCH_LOCKED',
      ownerUnitId: editsShared ? '' : String(actionableIds[0] ?? ''),
      trackingMode: 'SERIALIZED',
      serialSchemaId: '',
      plyCount: '2',
      contentMode: 'WITH_CONTENT',
      replacesTemplateId: '',
    };
  }
  return {
    code: template.code,
    version: String(template.version),
    name: template.name,
    promulgationDecision: template.promulgationDecision ?? '',
    approvedAt: template.approvedAt ?? todayIsoDate(),
    approvedBy: template.approvedBy ?? '',
    lineOfBusiness: template.lineOfBusiness ?? '',
    insuredObject: template.insuredObject ?? '',
    insuranceProductRef:
      template.insuranceProductRef != null ? String(template.insuranceProductRef) : '',
    distributionUnitId: String(template.distributionUnitId),
    managementUnitId: String(template.managementUnitId),
    ownershipScope: template.ownershipScope,
    ownerUnitId: template.ownerUnitId != null ? String(template.ownerUnitId) : '',
    trackingMode: template.certificateDetail?.trackingMode ?? 'SERIALIZED',
    serialSchemaId:
      template.certificateDetail?.serialSchemaId != null
        ? String(template.certificateDetail.serialSchemaId)
        : '',
    plyCount: String(template.certificateDetail?.plyCount ?? 1),
    contentMode: template.certificateDetail?.contentMode ?? 'WITH_CONTENT',
    replacesTemplateId:
      template.replacesTemplateId != null ? String(template.replacesTemplateId) : '',
  };
}

interface StagedTemplateImage {
  localId: string;
  file: File;
  previewUrl: string;
  kind: TemplateImageKind;
  plyNumber: number | null;
  caption: string | null;
}

function PageBody({ children }: PropsWithChildren) {
  return <div className="flex flex-col gap-4">{children}</div>;
}

function PageFooter({ children }: PropsWithChildren) {
  return <div className="flex flex-col gap-2 pt-6 sm:flex-row sm:justify-end">{children}</div>;
}

const LAYOUT_PARTS = {
  page: { Body: PageBody, Footer: PageFooter },
  sheet: { Body: SheetBody, Footer: SheetFooter },
};

export function TemplateForm({
  onClose,
  layout,
  editingTemplate,
  allTemplates,
  templatesLoading,
  hasPrintBatches,
  hasReceivedStock,
  readOnly = false,
}: TemplateFormProps) {
  const tr = useTranslate();
  const createMutation = useCreateCertificateTemplate();
  const updateMutation = useUpdateCertificateTemplate();
  const uploadImageMutation = useUploadCertificateTemplateImage();
  const deleteImageMutation = useDeleteCertificateTemplateImage();

  const actionableIds = useActionableCustodians('catalog.write').map((c) => c.id);
  const form = useForm<TemplateFormValues>({
    resolver: zodResolver(templateFormSchema),
    defaultValues: buildInitialValues(editingTemplate, actionableIds),
  });
  const errors = form.formState.errors;

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);

  const [existingImages, setExistingImages] = useState<PublicationTemplateImage[]>(
    () => editingTemplate?.images ?? [],
  );
  const [stagedImages, setStagedImages] = useState<StagedTemplateImage[]>([]);
  const stagedImagesRef = useRef<StagedTemplateImage[]>([]);
  stagedImagesRef.current = stagedImages;

  const [imgKind, setImgKind] = useState<TemplateImageKind>('FRONT');
  const [imgPlyNumber, setImgPlyNumber] = useState('1');
  const [imgCaption, setImgCaption] = useState('');
  const [imgFile, setImgFile] = useState<File | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [deletingImageId, setDeletingImageId] = useState<number | null>(null);
  const [imageError, setImageError] = useState<unknown>(null);
  const [viewerImageId, setViewerImageId] = useState<number | null>(null);

  const clearStagedImages = () => {
    for (const item of stagedImagesRef.current) {
      URL.revokeObjectURL(item.previewUrl);
    }
    setStagedImages([]);
  };

  useEffect(() => {
    return () => {
      for (const item of stagedImagesRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

  const isRetired = editingTemplate?.status === 'RETIRED';
  const disabledAll = readOnly || isRetired;
  const trackingInUse = editingTemplate != null && (hasPrintBatches || hasReceivedStock);
  const serialConfigLocked = disabledAll || trackingInUse;
  const imagesLocked = disabledAll || (editingTemplate != null && hasPrintBatches);

  const claimedSchemas = new Set<number>();
  for (const tpl of allTemplates) {
    if (
      tpl.status === 'ACTIVE' &&
      tpl.id !== editingTemplate?.id &&
      tpl.certificateDetail?.serialSchemaId != null
    ) {
      claimedSchemas.add(tpl.certificateDetail.serialSchemaId);
    }
  }

  const availableSchemas = SERIAL_SCHEMAS.filter(
    (s) => !claimedSchemas.has(s.id) || s.id === editingTemplate?.certificateDetail?.serialSchemaId,
  );

  const unitItems = PACKAGING_UNITS.map((u) => ({ value: String(u.id), label: tr(u.name) }));
  const scopeItems = [
    { value: 'HQ_SHARED', label: tr('Dùng chung') },
    { value: 'BRANCH_LOCKED', label: tr('Chỉ đơn vị') },
  ].filter(
    (item) =>
      item.value === 'BRANCH_LOCKED' ||
      actionableIds.includes(HEADQUARTERS_ID) ||
      editingTemplate?.ownershipScope === item.value,
  );
  const trackingItems = [
    { value: 'SERIALIZED', label: tr('Theo seri') },
    { value: 'QUANTITY', label: tr('Theo số lượng') },
  ];
  const contentItems = [
    { value: 'WITH_CONTENT', label: tr('In sẵn') },
    { value: 'BLANK', label: tr('Phôi trắng') },
  ];
  const defaultOwnerId = actionableIds.find((id) => id !== HEADQUARTERS_ID) ?? actionableIds[0];
  const ownerUnitItems = [
    { value: '', label: tr('Chọn đơn vị') },
    ...CUSTODIANS.filter((c) => actionableIds.includes(c.id) || c.id === editingTemplate?.ownerUnitId).map((c) => ({ value: String(c.id), label: c.shortLabel })),
  ];
  const schemaItems = [
    { value: '', label: availableSchemas.length > 0 ? tr('Chọn schema') : tr('Hết schema trống') },
    ...availableSchemas.map((s) => ({ value: String(s.id), label: s.example })),
  ];
  const replacementItems = [
    { value: '', label: tr('Không') },
    ...allTemplates
      .filter((t) => t.id !== editingTemplate?.id)
      .map((t) => ({ value: String(t.id), label: `${t.code} v${t.version} · ${t.name}` })),
  ];

  const handleValidSubmit = async (values: TemplateFormValues) => {
    if (disabledAll) return;

    setSubmitting(true);
    setSubmitError(null);

    const payload: CreateCertificateTemplateRequest = {
      code: values.code,
      version: Number(values.version),
      name: values.name,
      promulgationDecision: values.promulgationDecision,
      approvedAt: values.approvedAt,
      approvedBy: values.approvedBy || null,
      lineOfBusiness: values.lineOfBusiness || null,
      insuredObject: values.insuredObject || null,
      insuranceProductRef:
        values.insuranceProductRef.trim() !== '' ? Number(values.insuranceProductRef) : null,
      distributionUnitId: Number(values.distributionUnitId),
      managementUnitId: Number(values.managementUnitId),
      ownershipScope: values.ownershipScope,
      ownerUnitId:
        values.ownershipScope === 'BRANCH_LOCKED' && values.ownerUnitId !== ''
          ? Number(values.ownerUnitId)
          : null,
      trackingMode: values.trackingMode,
      serialSchemaId:
        values.trackingMode === 'SERIALIZED' && values.serialSchemaId !== ''
          ? Number(values.serialSchemaId)
          : null,
      plyCount: Number(values.plyCount),
      contentMode: values.contentMode,
      replacesTemplateId: values.replacesTemplateId !== '' ? Number(values.replacesTemplateId) : null,
    };

    try {
      if (editingTemplate) {
        await updateMutation.mutateAsync({ id: editingTemplate.id, payload });
        toast.success(tr('Đã cập nhật mẫu {code}.', { code: payload.code }));
      } else {
        const createdId = await createMutation.mutateAsync(payload);
        if (stagedImages.length > 0) {
          let failedCount = 0;
          for (const staged of stagedImages) {
            try {
              await uploadImageMutation.mutateAsync({
                templateId: createdId,
                input: {
                  file: staged.file,
                  kind: staged.kind,
                  plyNumber: staged.plyNumber,
                  caption: staged.caption,
                },
              });
            } catch {
              failedCount++;
            }
          }
          clearStagedImages();
          if (failedCount > 0) {
            toast.warning(
              tr('Đã tạo mẫu {code}, còn {failedCount} ảnh chưa tải lên được. Mở lại mẫu để tải tiếp.', {
                code: payload.code,
                failedCount,
              }),
            );
          } else {
            toast.success(
              tr('Đã tạo mẫu {code} kèm {count} ảnh.', {
                code: payload.code,
                count: stagedImages.length,
              }),
            );
          }
        } else {
          toast.success(tr('Đã tạo mẫu {code}.', { code: payload.code }));
        }
      }
      onClose();
    } catch (err) {
      setSubmitError(err);
      if (err instanceof ApiClientError) {
        applyServerFieldErrors(form.setError, err.fieldErrors);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddOrUploadImage = async () => {
    if (!imgFile || imagesLocked) return;
    setImageError(null);

    const maxPly = Math.max(1, Number(form.getValues('plyCount')) || 1);
    const parsedPly = imgKind === 'PLY' ? Number(imgPlyNumber) : null;
    if (imgKind === 'PLY') {
      if (!parsedPly || !Number.isInteger(parsedPly) || parsedPly < 1 || parsedPly > maxPly) {
        setImageError(new Error(tr('Nhập liên thứ từ 1 đến {maxPly}.', { maxPly })));
        return;
      }
    }

    const activeKinds = editingTemplate ? existingImages : stagedImages;
    if (
      (imgKind === 'FRONT' || imgKind === 'BACK') &&
      activeKinds.some((img) => img.kind === imgKind)
    ) {
      setImageError(
        new Error(
          tr('Đã có ảnh {label}. Xóa ảnh cũ trước.', {
            label: getTemplateImageLabel(imgKind),
          }),
        ),
      );
      return;
    }
    if (
      imgKind === 'PLY' &&
      parsedPly !== null &&
      activeKinds.some((img) => img.kind === 'PLY' && img.plyNumber === parsedPly)
    ) {
      setImageError(
        new Error(
          tr('Đã có ảnh liên {parsedPly}. Xóa ảnh cũ trước.', { parsedPly }),
        ),
      );
      return;
    }

    if (!editingTemplate) {
      const previewUrl = URL.createObjectURL(imgFile);
      setStagedImages((prev) => [
        ...prev,
        {
          localId: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          file: imgFile,
          previewUrl,
          kind: imgKind,
          plyNumber: parsedPly,
          caption: imgCaption.trim() || null,
        },
      ]);
      setImgFile(null);
      setImgCaption('');
      return;
    }

    setUploadingImage(true);
    try {
      await uploadImageMutation.mutateAsync({
        templateId: editingTemplate.id,
        input: {
          file: imgFile,
          kind: imgKind,
          plyNumber: parsedPly,
          caption: imgCaption.trim() || null,
        },
      });
      const refreshed = await getCertificateTemplate(editingTemplate.id);
      setExistingImages(refreshed.images ?? []);
      setImgFile(null);
      setImgCaption('');
      toast.success(tr('Đã tải ảnh lên.'));
    } catch (err) {
      setImageError(err);
    } finally {
      setUploadingImage(false);
    }
  };

  const handleDeleteExistingImage = async (imageId: number) => {
    if (!editingTemplate || imagesLocked) return;
    setDeletingImageId(imageId);
    setImageError(null);
    try {
      await deleteImageMutation.mutateAsync({ templateId: editingTemplate.id, imageId });
      setExistingImages((prev) => prev.filter((img) => img.id !== imageId));
      toast.success(tr('Đã xóa ảnh.'));
    } catch (err) {
      setImageError(err);
    } finally {
      setDeletingImageId(null);
    }
  };

  const handleRemoveStagedImage = (localId: string) => {
    setStagedImages((prev) => {
      const target = prev.find((item) => item.localId === localId);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.localId !== localId);
    });
  };

  const plyCount = form.watch('plyCount');
  const { Body, Footer } = LAYOUT_PARTS[layout];

  return (
    <>
        <form onSubmit={form.handleSubmit(handleValidSubmit)} noValidate data-testid="template-form" className={cn('flex flex-1 flex-col', layout === 'sheet' && 'min-h-0')}>
          <Body>
            <ApiErrorBanner error={submitError} />

            <FieldGroup>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Field
                  className="sm:col-span-2"
                  data-invalid={Boolean(errors.code) || undefined}
                  data-disabled={disabledAll || undefined}
                >
                  <FieldLabel htmlFor="tpl-code">{tr('Mã mẫu')} *</FieldLabel>
                  <Input
                    id="tpl-code"
                    {...form.register('code')}
                    disabled={disabledAll}
                    aria-invalid={Boolean(errors.code) || undefined}
                    placeholder={tr('VD: 67/2023M')}
                  />
                  {errors.code ? <FieldError>{errors.code.message}</FieldError> : null}
                </Field>

                <Field
                  data-invalid={Boolean(errors.version) || undefined}
                  data-disabled={disabledAll || undefined}
                >
                  <FieldLabel htmlFor="tpl-version">{tr('Phiên bản')} *</FieldLabel>
                  <Input
                    id="tpl-version"
                    type="number"
                    min={1}
                    {...form.register('version')}
                    disabled={disabledAll}
                    aria-invalid={Boolean(errors.version) || undefined}
                  />
                  {errors.version ? <FieldError>{errors.version.message}</FieldError> : null}
                </Field>
              </div>

              <Field
                data-invalid={Boolean(errors.name) || undefined}
                data-disabled={disabledAll || undefined}
              >
                <FieldLabel htmlFor="tpl-name">{tr('Tên mẫu')} *</FieldLabel>
                <Input
                  id="tpl-name"
                  {...form.register('name')}
                  disabled={disabledAll}
                  aria-invalid={Boolean(errors.name) || undefined}
                  placeholder={tr('VD: BH TNDS xe mô tô')}
                />
                {errors.name ? <FieldError>{errors.name.message}</FieldError> : null}
              </Field>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Field
                  data-invalid={Boolean(errors.promulgationDecision) || undefined}
                  data-disabled={disabledAll || undefined}
                >
                  <FieldLabel htmlFor="tpl-decision">{tr('QĐ ban hành')} *</FieldLabel>
                  <Input
                    id="tpl-decision"
                    {...form.register('promulgationDecision')}
                    disabled={disabledAll}
                    aria-invalid={Boolean(errors.promulgationDecision) || undefined}
                    placeholder={tr('VD: 67/2023')}
                  />
                  {errors.promulgationDecision ? (
                    <FieldError>{errors.promulgationDecision.message}</FieldError>
                  ) : null}
                </Field>

                <Field
                  data-invalid={Boolean(errors.approvedAt) || undefined}
                  data-disabled={disabledAll || undefined}
                >
                  <FieldLabel htmlFor="tpl-approved-at">{tr('Ngày duyệt')} *</FieldLabel>
                  <Controller
                    control={form.control}
                    name="approvedAt"
                    render={({ field }) => (
                      <DatePicker
                        id="tpl-approved-at"
                        value={field.value}
                        onValueChange={field.onChange}
                        disabled={disabledAll}
                        aria-invalid={Boolean(errors.approvedAt) || undefined}
                      />
                    )}
                  />
                  {errors.approvedAt ? <FieldError>{errors.approvedAt.message}</FieldError> : null}
                </Field>

                <Field data-disabled={disabledAll || undefined}>
                  <FieldLabel htmlFor="tpl-approved-by">{tr('Người duyệt')}</FieldLabel>
                  <Input
                    id="tpl-approved-by"
                    {...form.register('approvedBy')}
                    disabled={disabledAll}
                    placeholder={tr('VD: Ban TGĐ')}
                  />
                </Field>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Field data-disabled={disabledAll || undefined}>
                  <FieldLabel htmlFor="tpl-lob">{tr('Nghiệp vụ')}</FieldLabel>
                  <Input
                    id="tpl-lob"
                    {...form.register('lineOfBusiness')}
                    disabled={disabledAll}
                    placeholder={tr('VD: BH XeCG')}
                  />
                </Field>

                <Field data-disabled={disabledAll || undefined}>
                  <FieldLabel htmlFor="tpl-insured-obj">{tr('Đối tượng')}</FieldLabel>
                  <Input
                    id="tpl-insured-obj"
                    {...form.register('insuredObject')}
                    disabled={disabledAll}
                    placeholder={tr('VD: Xe máy')}
                  />
                </Field>

                <Field data-disabled={disabledAll || undefined}>
                  <FieldLabel htmlFor="tpl-product-ref">{tr('Mã sản phẩm')}</FieldLabel>
                  <Input
                    id="tpl-product-ref"
                    type="number"
                    {...form.register('insuranceProductRef')}
                    disabled={disabledAll}
                    placeholder={tr('Tùy chọn')}
                  />
                  {errors.insuranceProductRef ? (
                    <FieldError>{errors.insuranceProductRef.message}</FieldError>
                  ) : null}
                </Field>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field
                  data-invalid={Boolean(errors.distributionUnitId) || undefined}
                  data-disabled={disabledAll || undefined}
                >
                  <FieldLabel>{tr('Đơn vị phân phối')} *</FieldLabel>
                  <Controller
                    control={form.control}
                    name="distributionUnitId"
                    render={({ field }) => (
                      <Select
                        items={unitItems}
                        value={field.value}
                        onValueChange={(v) => {
                          if (v) field.onChange(v);
                        }}
                        disabled={disabledAll}
                      >
                        <SelectTrigger aria-label={tr('Đơn vị phân phối')} className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent alignItemWithTrigger={false}>
                          <SelectGroup>
                            {unitItems.map((item) => (
                              <SelectItem key={item.value} value={item.value}>
                                {item.label}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    )}
                  />
                  {errors.distributionUnitId ? (
                    <FieldError>{errors.distributionUnitId.message}</FieldError>
                  ) : null}
                </Field>

                <Field
                  data-invalid={Boolean(errors.managementUnitId) || undefined}
                  data-disabled={disabledAll || undefined}
                >
                  <FieldLabel>{tr('Đơn vị quản lý')} *</FieldLabel>
                  <Controller
                    control={form.control}
                    name="managementUnitId"
                    render={({ field }) => (
                      <Select
                        items={unitItems}
                        value={field.value}
                        onValueChange={(v) => {
                          if (v) field.onChange(v);
                        }}
                        disabled={disabledAll}
                      >
                        <SelectTrigger aria-label={tr('Đơn vị quản lý')} className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent alignItemWithTrigger={false}>
                          <SelectGroup>
                            {unitItems.map((item) => (
                              <SelectItem key={item.value} value={item.value}>
                                {item.label}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    )}
                  />
                  {errors.managementUnitId ? (
                    <FieldError>{errors.managementUnitId.message}</FieldError>
                  ) : null}
                </Field>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field
                  data-invalid={Boolean(errors.ownershipScope) || undefined}
                  data-disabled={disabledAll || undefined}
                >
                  <FieldLabel>{tr('Phạm vi')} *</FieldLabel>
                  <Controller
                    control={form.control}
                    name="ownershipScope"
                    render={({ field }) => (
                      <Select
                        items={scopeItems}
                        value={field.value}
                        onValueChange={(v) => {
                          if (v === 'HQ_SHARED' || v === 'BRANCH_LOCKED') {
                            form.setValue(
                              'ownerUnitId',
                              v === 'HQ_SHARED' ? '' : form.getValues('ownerUnitId') || String(defaultOwnerId ?? ''),
                            );
                            field.onChange(v);
                          }
                        }}
                        disabled={disabledAll}
                      >
                        <SelectTrigger aria-label={tr('Phạm vi')} className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent alignItemWithTrigger={false}>
                          <SelectGroup>
                            {scopeItems.map((item) => (
                              <SelectItem key={item.value} value={item.value}>
                                {item.label}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    )}
                  />
                  {errors.ownershipScope ? (
                    <FieldError>{errors.ownershipScope.message}</FieldError>
                  ) : null}
                </Field>

                {form.watch('ownershipScope') === 'BRANCH_LOCKED' ? (
                  <Field
                    data-invalid={Boolean(errors.ownerUnitId) || undefined}
                    data-disabled={disabledAll || undefined}
                  >
                    <FieldLabel>{tr('Đơn vị sở hữu')} *</FieldLabel>
                    <Controller
                      control={form.control}
                      name="ownerUnitId"
                      render={({ field }) => (
                        <Select
                          items={ownerUnitItems}
                          value={field.value}
                          onValueChange={(v) => field.onChange(v ?? '')}
                          disabled={disabledAll}
                        >
                          <SelectTrigger aria-label={tr('Đơn vị sở hữu')} className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent alignItemWithTrigger={false}>
                            <SelectGroup>
                              {ownerUnitItems.map((item) => (
                                <SelectItem key={item.value || 'empty'} value={item.value}>
                                  {item.label}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                      )}
                    />
                    {errors.ownerUnitId ? (
                      <FieldError>{errors.ownerUnitId.message}</FieldError>
                    ) : null}
                  </Field>
                ) : null}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field
                  data-invalid={Boolean(errors.trackingMode) || undefined}
                  data-disabled={serialConfigLocked || undefined}
                >
                  <FieldLabel>{tr('Cách theo dõi')} *</FieldLabel>
                  <Controller
                    control={form.control}
                    name="trackingMode"
                    render={({ field }) => (
                      <Select
                        items={trackingItems}
                        value={field.value}
                        onValueChange={(v) => {
                          if (v === 'SERIALIZED' || v === 'QUANTITY') {
                            form.setValue(
                              'serialSchemaId',
                              v === 'QUANTITY' ? '' : form.getValues('serialSchemaId'),
                            );
                            field.onChange(v);
                          }
                        }}
                        disabled={serialConfigLocked}
                      >
                        <SelectTrigger
                          aria-label={tr('Cách theo dõi')}
                          data-testid="tpl-tracking-mode"
                          className="w-full"
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent alignItemWithTrigger={false}>
                          <SelectGroup>
                            {trackingItems.map((item) => (
                              <SelectItem key={item.value} value={item.value}>
                                {item.label}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    )}
                  />
                  {trackingInUse ? (
                    <FieldDescription>
                      {tr('Đã in hoặc nhập kho nên không đổi được.')}
                    </FieldDescription>
                  ) : null}
                  {errors.trackingMode ? (
                    <FieldError>{errors.trackingMode.message}</FieldError>
                  ) : null}
                </Field>

                {form.watch('trackingMode') === 'SERIALIZED' ? (
                  <Field
                    data-invalid={Boolean(errors.serialSchemaId) || undefined}
                    data-disabled={serialConfigLocked || undefined}
                  >
                    <FieldLabel>Serial Schema *</FieldLabel>
                    <Controller
                      control={form.control}
                      name="serialSchemaId"
                      render={({ field }) => (
                        <Select
                          items={schemaItems}
                          value={field.value}
                          onValueChange={(v) => field.onChange(v ?? '')}
                          disabled={serialConfigLocked || templatesLoading}
                        >
                          <SelectTrigger
                            aria-label="Serial Schema"
                            data-testid="tpl-serial-schema"
                            className="w-full"
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent alignItemWithTrigger={false}>
                            <SelectGroup>
                              {schemaItems.map((item) => (
                                <SelectItem key={item.value || 'empty'} value={item.value}>
                                  {item.label}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                      )}
                    />
                    {errors.serialSchemaId ? (
                      <FieldError>{errors.serialSchemaId.message}</FieldError>
                    ) : null}
                  </Field>
                ) : null}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Field
                  data-invalid={Boolean(errors.plyCount) || undefined}
                  data-disabled={disabledAll || undefined}
                >
                  <FieldLabel htmlFor="tpl-ply-count">{tr('Số liên')} *</FieldLabel>
                  <Input
                    id="tpl-ply-count"
                    type="number"
                    min={1}
                    {...form.register('plyCount')}
                    disabled={disabledAll}
                    aria-invalid={Boolean(errors.plyCount) || undefined}
                  />
                  {errors.plyCount ? <FieldError>{errors.plyCount.message}</FieldError> : null}
                </Field>

                <Field
                  data-invalid={Boolean(errors.contentMode) || undefined}
                  data-disabled={disabledAll || undefined}
                >
                  <FieldLabel>{tr('Nội dung')} *</FieldLabel>
                  <Controller
                    control={form.control}
                    name="contentMode"
                    render={({ field }) => (
                      <Select
                        items={contentItems}
                        value={field.value}
                        onValueChange={(v) => {
                          if (v === 'WITH_CONTENT' || v === 'BLANK') {
                            field.onChange(v);
                          }
                        }}
                        disabled={disabledAll}
                      >
                        <SelectTrigger aria-label={tr('Nội dung')} className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent alignItemWithTrigger={false}>
                          <SelectGroup>
                            {contentItems.map((item) => (
                              <SelectItem key={item.value} value={item.value}>
                                {item.label}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    )}
                  />
                  {errors.contentMode ? (
                    <FieldError>{errors.contentMode.message}</FieldError>
                  ) : null}
                </Field>

                <Field
                  data-invalid={Boolean(errors.replacesTemplateId) || undefined}
                  data-disabled={disabledAll || undefined}
                >
                  <FieldLabel>{tr('Thay thế mẫu')}</FieldLabel>
                  <Controller
                    control={form.control}
                    name="replacesTemplateId"
                    render={({ field }) => (
                      <Select
                        items={replacementItems}
                        value={field.value}
                        onValueChange={(v) => field.onChange(v ?? '')}
                        disabled={disabledAll}
                      >
                        <SelectTrigger aria-label={tr('Thay thế mẫu')} className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent alignItemWithTrigger={false}>
                          <SelectGroup>
                            {replacementItems.map((item) => (
                              <SelectItem key={item.value || 'empty'} value={item.value}>
                                {item.label}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    )}
                  />
                  {errors.replacesTemplateId ? (
                    <FieldError>{errors.replacesTemplateId.message}</FieldError>
                  ) : null}
                </Field>
              </div>
            </FieldGroup>

            <div className="flex flex-col gap-3 rounded-2xl border bg-muted/20 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-medium">{tr('Hình ảnh')}</h3>
                  <p className="text-xs text-muted-foreground">
                    {tr('PNG, JPEG, WebP · tối đa 5 MB')}
                  </p>
                </div>
                {imagesLocked ? (
                  <Badge variant="secondary" className="gap-1">
                    <Lock className="size-3" />
                    {isRetired
                      ? tr('Đã ngưng')
                      : hasPrintBatches
                        ? tr('Khóa sau khi in')
                        : tr('Chỉ xem')}
                  </Badge>
                ) : null}
              </div>

              <ApiErrorBanner error={imageError} />

              {editingTemplate ? (
                existingImages.length === 0 ? (
                  <p className="py-2 text-xs text-muted-foreground">
                    {tr('Chưa có ảnh.')}
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {existingImages.map((img) => {
                      const imgUrl = getTemplateImageContentUrl(editingTemplate.id, img.id);
                      return (
                        <div
                          key={img.id}
                          className="flex items-center gap-3 rounded-xl border bg-background p-2"
                        >
                          <button
                            type="button"
                            onClick={() => setViewerImageId(img.id)}
                            className="group relative size-14 shrink-0 overflow-hidden rounded border bg-muted"
                            title={tr('Xem phóng to')}
                          >
                            <img
                              src={imgUrl}
                              alt={getTemplateImageLabel(img.kind, img.plyNumber)}
                              className="size-full object-cover"
                            />
                            <span className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity group-hover:opacity-100">
                              <Eye className="size-4 text-white" />
                            </span>
                          </button>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <Badge variant="outline" className="text-[11px]">
                                {getTemplateImageLabel(img.kind, img.plyNumber)}
                              </Badge>
                              <span className="text-[11px] text-muted-foreground">
                                {formatImageByteSize(img.byteSize)}
                              </span>
                            </div>
                            {img.caption ? (
                              <p className="truncate text-xs font-medium">{img.caption}</p>
                            ) : null}
                            <p className="truncate text-[11px] text-muted-foreground">
                              {img.fileName}
                            </p>
                          </div>
                          {!imagesLocked ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label={tr('Xóa ảnh {label}', {
                                label: getTemplateImageLabel(img.kind, img.plyNumber),
                              })}
                              disabled={deletingImageId === img.id}
                              onClick={() => void handleDeleteExistingImage(img.id)}
                            >
                              {deletingImageId === img.id ? (
                                <Spinner />
                              ) : (
                                <Trash2 className="size-4 text-destructive" />
                              )}
                            </Button>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                )
              ) : stagedImages.length > 0 ? (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {stagedImages.map((img) => (
                    <div
                      key={img.localId}
                      className="flex items-center gap-3 rounded-xl border bg-background p-2"
                    >
                      <img
                        src={img.previewUrl}
                        alt={getTemplateImageLabel(img.kind, img.plyNumber)}
                        className="size-14 shrink-0 rounded border object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <Badge variant="outline" className="text-[11px]">
                            {getTemplateImageLabel(img.kind, img.plyNumber)}
                          </Badge>
                          <span className="text-[11px] text-muted-foreground">
                            {formatImageByteSize(img.file.size)}
                          </span>
                        </div>
                        {img.caption ? (
                          <p className="truncate text-xs font-medium">{img.caption}</p>
                        ) : null}
                        <p className="truncate text-[11px] text-muted-foreground">
                          {tr('{name} (chưa tải lên)', { name: img.file.name })}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={tr('Bỏ ảnh {name}', { name: img.file.name })}
                        onClick={() => handleRemoveStagedImage(img.localId)}
                      >
                        <Trash2 className="size-4 text-destructive" />
                      </Button>
                    </div>
                  ))}
                </div>
              ) : null}

              {!imagesLocked ? (
                <div className="grid grid-cols-1 gap-2.5 border-t pt-3 sm:grid-cols-12">
                  <div className={imgKind === 'PLY' ? 'sm:col-span-4' : 'sm:col-span-5'}>
                    <Field>
                      <FieldLabel>{tr('Loại ảnh')}</FieldLabel>
                      <Select
                        items={TEMPLATE_IMAGE_KIND_ITEMS.map((i) => ({
                          value: i.value,
                          label: tr(i.label),
                        }))}
                        value={imgKind}
                        onValueChange={(v) => {
                          if (
                            v === 'FRONT' ||
                            v === 'BACK' ||
                            v === 'PLY' ||
                            v === 'SPECIMEN'
                          ) {
                            setImgKind(v);
                          }
                        }}
                      >
                        <SelectTrigger aria-label={tr('Loại ảnh')} className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent alignItemWithTrigger={false}>
                          <SelectGroup>
                            {TEMPLATE_IMAGE_KIND_ITEMS.map((item) => (
                              <SelectItem key={item.value} value={item.value}>
                                {tr(item.label)}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    </Field>
                  </div>

                  {imgKind === 'PLY' ? (
                    <div className="sm:col-span-2">
                      <Field>
                        <FieldLabel htmlFor="tpl-img-ply-number">{tr('Liên thứ')} *</FieldLabel>
                        <Input
                          id="tpl-img-ply-number"
                          type="number"
                          min={1}
                          max={Math.max(1, Number(plyCount) || 1)}
                          value={imgPlyNumber}
                          onChange={(e) => setImgPlyNumber(e.target.value)}
                        />
                      </Field>
                    </div>
                  ) : null}

                  <div className={imgKind === 'PLY' ? 'sm:col-span-6' : 'sm:col-span-7'}>
                    <Field>
                      <FieldLabel htmlFor="tpl-img-caption">{tr('Ghi chú')}</FieldLabel>
                      <Input
                        id="tpl-img-caption"
                        value={imgCaption}
                        onChange={(e) => setImgCaption(e.target.value)}
                        placeholder={tr('VD: Bản kèm QĐ')}
                      />
                    </Field>
                  </div>

                  <div className="flex flex-col gap-2 sm:col-span-12 sm:flex-row sm:items-end">
                    <div className="flex-1">
                      <Field>
                        <FieldLabel htmlFor="tpl-img-file">{tr('Tệp ảnh')}</FieldLabel>
                        <TemplateImageDropzone
                          id="tpl-img-file"
                          file={imgFile}
                          onSelect={(file) => {
                            setImageError(null);
                            setImgFile(file);
                          }}
                          onReject={(message) => setImageError(new Error(message))}
                        />
                      </Field>
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={!imgFile || uploadingImage}
                      onClick={() => void handleAddOrUploadImage()}
                    >
                      {uploadingImage ? (
                        <Spinner data-icon="inline-start" />
                      ) : (
                        <ImagePlus data-icon="inline-start" />
                      )}
                      {editingTemplate ? tr('Tải ảnh lên') : tr('Thêm ảnh')}
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          </Body>

          <Footer>
            <Button type="button" variant={layout === 'sheet' ? 'ghost' : 'outline'} onClick={onClose}>
              {disabledAll ? tr('Đóng') : tr('Hủy')}
            </Button>
            {!disabledAll ? (
              <Button type="submit" disabled={submitting}>
                {submitting ? <Spinner data-icon="inline-start" /> : null}
                {editingTemplate ? tr('Lưu thay đổi') : tr('Tạo mẫu')}
              </Button>
            ) : null}
          </Footer>
        </form>
      {editingTemplate ? (
        <TemplateImageViewerDialog
          template={editingTemplate}
          images={existingImages}
          initialImageId={viewerImageId}
          open={viewerImageId !== null}
          onOpenChange={(nextOpen) => {
            if (!nextOpen) setViewerImageId(null);
          }}
        />
      ) : null}
    </>
  );
}
