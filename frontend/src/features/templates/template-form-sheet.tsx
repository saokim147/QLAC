import { useEffect, useRef, useState, type ChangeEvent } from 'react';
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
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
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
  getSerialSchemaLabel,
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
import { todayIsoDate } from '@/utils/date';
import {
  ACCEPTED_TEMPLATE_IMAGE_MIME,
  formatImageByteSize,
  getTemplateImageLabel,
  MAX_TEMPLATE_IMAGE_BYTES,
  TEMPLATE_IMAGE_KIND_ITEMS,
} from './template-image-helpers';
import { TemplateImageViewerDialog } from './template-image-viewer-dialog';

interface TemplateFormSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingTemplate: PublicationTemplate | null;
  allTemplates: PublicationTemplate[];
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
      serialSchemaId: '1',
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

export function TemplateFormSheet({
  open,
  onOpenChange,
  editingTemplate,
  allTemplates,
  hasPrintBatches,
  hasReceivedStock,
  readOnly = false,
}: TemplateFormSheetProps) {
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
  const fileInputRef = useRef<HTMLInputElement | null>(null);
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

  useEffect(() => {
    if (open) {
      form.reset(buildInitialValues(editingTemplate, actionableIds));
      setSubmitError(null);
      setExistingImages(editingTemplate?.images ?? []);
      clearStagedImages();
      setImgKind('FRONT');
      setImgPlyNumber('1');
      setImgCaption('');
      setImgFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setImageError(null);
      setViewerImageId(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingTemplate]);

  const isRetired = editingTemplate?.status === 'RETIRED';
  const disabledAll = readOnly || isRetired;
  const trackingInUse = editingTemplate != null && (hasPrintBatches || hasReceivedStock);
  const serialConfigLocked = disabledAll || trackingInUse;
  const imagesLocked = disabledAll || (editingTemplate != null && hasPrintBatches);

  const claimedSchemas = new Map<number, string>();
  for (const tpl of allTemplates) {
    if (
      tpl.status === 'ACTIVE' &&
      tpl.id !== editingTemplate?.id &&
      tpl.certificateDetail?.serialSchemaId != null
    ) {
      claimedSchemas.set(tpl.certificateDetail.serialSchemaId, `${tpl.code} v${tpl.version}`);
    }
  }

  const unitItems = PACKAGING_UNITS.map((u) => ({ value: String(u.id), label: tr(u.name) }));
  const scopeItems = [
    { value: 'HQ_SHARED', label: tr('Dùng chung toàn hệ thống (HQ_SHARED)') },
    { value: 'BRANCH_LOCKED', label: tr('Khóa theo đơn vị (BRANCH_LOCKED)') },
  ].filter(
    (item) =>
      item.value === 'BRANCH_LOCKED' ||
      actionableIds.includes(HEADQUARTERS_ID) ||
      editingTemplate?.ownershipScope === item.value,
  );
  const trackingItems = [
    { value: 'SERIALIZED', label: tr('Quản lý theo Seri (SERIALIZED)') },
    { value: 'QUANTITY', label: tr('Quản lý theo Số lượng (QUANTITY)') },
  ];
  const contentItems = [
    { value: 'WITH_CONTENT', label: tr('In sẵn nội dung (WITH_CONTENT)') },
    { value: 'BLANK', label: tr('Phôi trắng (BLANK)') },
  ];
  const defaultOwnerId = actionableIds.find((id) => id !== HEADQUARTERS_ID) ?? actionableIds[0];
  const ownerUnitItems = [
    { value: '', label: tr('— Chọn đơn vị sở hữu —') },
    ...CUSTODIANS.filter((c) => actionableIds.includes(c.id) || c.id === editingTemplate?.ownerUnitId).map((c) => ({ value: String(c.id), label: c.shortLabel })),
  ];
  const schemaItems = [
    { value: '', label: tr('— Chọn Serial Schema —') },
    ...SERIAL_SCHEMAS.map((s) => {
      const claimedBy = claimedSchemas.get(s.id);
      return {
        value: String(s.id),
        label: claimedBy
          ? tr('{schema} — Đang dùng bởi {claimedBy}', { schema: getSerialSchemaLabel(s), claimedBy })
          : getSerialSchemaLabel(s),
      };
    }),
  ];
  const replacementItems = [
    { value: '', label: tr('— Không thay thế mẫu nào —') },
    ...allTemplates
      .filter((t) => t.id !== editingTemplate?.id)
      .map((t) => ({ value: String(t.id), label: `#${t.id} ${t.code} v${t.version} — ${t.name}` })),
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
        toast.success(tr('Đã cập nhật mẫu ấn chỉ {code}.', { code: payload.code }));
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
              tr('Đã tạo mẫu ấn chỉ {code}, nhưng {failedCount} hình ảnh tải lên thất bại. Bạn có thể mở lại mẫu để tải bổ sung.', {
                code: payload.code,
                failedCount,
              }),
            );
          } else {
            toast.success(
              tr('Đã tạo mới mẫu ấn chỉ {code} kèm {count} hình ảnh.', {
                code: payload.code,
                count: stagedImages.length,
              }),
            );
          }
        } else {
          toast.success(tr('Đã tạo mới mẫu ấn chỉ {code}.', { code: payload.code }));
        }
      }
      onOpenChange(false);
    } catch (err) {
      setSubmitError(err);
      if (err instanceof ApiClientError) {
        applyServerFieldErrors(form.setError, err.fieldErrors);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleFileSelected = (e: ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0] ?? null;
    setImageError(null);
    if (selected && selected.size > MAX_TEMPLATE_IMAGE_BYTES) {
      setImageError(new Error(tr('Dung lượng ảnh không được vượt quá 5 MB.')));
      e.target.value = '';
      setImgFile(null);
      return;
    }
    setImgFile(selected);
  };

  const handleAddOrUploadImage = async () => {
    if (!imgFile || imagesLocked) return;
    setImageError(null);

    const maxPly = Math.max(1, Number(form.getValues('plyCount')) || 1);
    const parsedPly = imgKind === 'PLY' ? Number(imgPlyNumber) : null;
    if (imgKind === 'PLY') {
      if (!parsedPly || !Number.isInteger(parsedPly) || parsedPly < 1 || parsedPly > maxPly) {
        setImageError(new Error(tr('Liên thứ phải là số nguyên từ 1 đến {maxPly}.', { maxPly })));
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
          tr('Mẫu đã có ảnh {label}. Vui lòng xóa ảnh cũ trước khi tải ảnh thay thế.', {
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
          tr('Mẫu đã có ảnh cho Liên {parsedPly}. Vui lòng xóa ảnh cũ trước khi tải ảnh thay thế.', { parsedPly }),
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
      if (fileInputRef.current) fileInputRef.current.value = '';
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
      if (fileInputRef.current) fileInputRef.current.value = '';
      toast.success(tr('Đã tải ảnh mẫu ấn chỉ lên.'));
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
      toast.success(tr('Đã xóa ảnh mẫu ấn chỉ.'));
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

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col overflow-y-auto sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>
            {editingTemplate
              ? disabledAll
                ? tr('Xem chi tiết mẫu ấn chỉ #{id}', { id: editingTemplate.id })
                : tr('Sửa mẫu ấn chỉ #{id}', { id: editingTemplate.id })
              : tr('Thêm mới mẫu ấn chỉ')}
          </SheetTitle>
          {isRetired ? (
            <SheetDescription>{tr('Mẫu ấn chỉ đã ngưng sử dụng (RETIRED) — chỉ xem thông tin.')}</SheetDescription>
          ) : null}
        </SheetHeader>

        <form onSubmit={form.handleSubmit(handleValidSubmit)} noValidate className="flex flex-1 flex-col gap-4 px-4 pb-4">
          <ApiErrorBanner error={submitError} />

          <FieldGroup>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Field
                className="sm:col-span-2"
                data-invalid={Boolean(errors.code) || undefined}
                data-disabled={disabledAll || undefined}
              >
                <FieldLabel htmlFor="tpl-code">{tr('Mã mẫu ấn chỉ')} *</FieldLabel>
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
              <FieldLabel htmlFor="tpl-name">{tr('Tên mẫu ấn chỉ')} *</FieldLabel>
              <Input
                id="tpl-name"
                {...form.register('name')}
                disabled={disabledAll}
                aria-invalid={Boolean(errors.name) || undefined}
                placeholder={tr('VD: Giấy chứng nhận BH TNDS Xe mô tô')}
              />
              {errors.name ? <FieldError>{errors.name.message}</FieldError> : null}
            </Field>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Field
                data-invalid={Boolean(errors.promulgationDecision) || undefined}
                data-disabled={disabledAll || undefined}
              >
                <FieldLabel htmlFor="tpl-decision">{tr('Quyết định ban hành')} *</FieldLabel>
                <Input
                  id="tpl-decision"
                  {...form.register('promulgationDecision')}
                  disabled={disabledAll}
                  aria-invalid={Boolean(errors.promulgationDecision) || undefined}
                  placeholder={tr('VD: QĐ 67/2023')}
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
                <FieldLabel htmlFor="tpl-lob">{tr('Nghiệp vụ bảo hiểm')}</FieldLabel>
                <Input
                  id="tpl-lob"
                  {...form.register('lineOfBusiness')}
                  disabled={disabledAll}
                  placeholder={tr('VD: BH XeCG, BHCN')}
                />
              </Field>

              <Field data-disabled={disabledAll || undefined}>
                <FieldLabel htmlFor="tpl-insured-obj">{tr('Đối tượng bảo hiểm')}</FieldLabel>
                <Input
                  id="tpl-insured-obj"
                  {...form.register('insuredObject')}
                  disabled={disabledAll}
                  placeholder={tr('VD: Xe gắn máy')}
                />
              </Field>

              <Field data-disabled={disabledAll || undefined}>
                <FieldLabel htmlFor="tpl-product-ref">{tr('Mã SP tham chiếu')}</FieldLabel>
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
                <FieldLabel>{tr('Phạm vi sở hữu')} *</FieldLabel>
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
                      <SelectTrigger aria-label={tr('Phạm vi sở hữu')} className="w-full">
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
                            v === 'QUANTITY' ? '' : form.getValues('serialSchemaId') || '1',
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
                    {tr('Đã phát sinh lô in hoặc đã nhập kho — không thể thay đổi cách theo dõi hoặc Serial Schema.')}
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
                        disabled={serialConfigLocked}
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
                <FieldLabel>{tr('Kiểu nội dung')} *</FieldLabel>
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
                      <SelectTrigger aria-label={tr('Kiểu nội dung')} className="w-full">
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

          <div className="flex flex-col gap-3 rounded-lg border bg-muted/20 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-medium">{tr('Hình ảnh mẫu ấn chỉ')}</h3>
                <p className="text-xs text-muted-foreground">
                  {tr('PNG, JPEG, WebP · tối đa 5 MB')}
                </p>
              </div>
              {imagesLocked ? (
                <Badge variant="secondary" className="gap-1">
                  <Lock className="size-3" />
                  {isRetired
                    ? tr('Đã ngưng sử dụng')
                    : hasPrintBatches
                      ? tr('Đã khóa sau khi in')
                      : tr('Chế độ chỉ xem')}
                </Badge>
              ) : null}
            </div>

            <ApiErrorBanner error={imageError} />

            {editingTemplate ? (
              existingImages.length === 0 ? (
                <p className="py-2 text-xs text-muted-foreground">
                  {tr('Mẫu ấn chỉ này chưa có hình ảnh đính kèm.')}
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {existingImages.map((img) => {
                    const imgUrl = getTemplateImageContentUrl(editingTemplate.id, img.id);
                    return (
                      <div
                        key={img.id}
                        className="flex items-center gap-3 rounded-md border bg-background p-2"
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
                    className="flex items-center gap-3 rounded-md border bg-background p-2"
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
                        {tr('{name} (sẽ tải lên khi tạo mẫu)', { name: img.file.name })}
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
                    <FieldLabel>{tr('Phân loại ảnh')}</FieldLabel>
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
                      <SelectTrigger aria-label={tr('Phân loại ảnh')} className="w-full">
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
                    <FieldLabel htmlFor="tpl-img-caption">{tr('Ghi chú ảnh')}</FieldLabel>
                    <Input
                      id="tpl-img-caption"
                      value={imgCaption}
                      onChange={(e) => setImgCaption(e.target.value)}
                      placeholder={tr('VD: Bản mẫu ban hành kèm QĐ')}
                    />
                  </Field>
                </div>

                <div className="flex flex-col gap-2 sm:col-span-12 sm:flex-row sm:items-end">
                  <div className="flex-1">
                    <Field>
                      <FieldLabel htmlFor="tpl-img-file">{tr('Tệp hình ảnh')}</FieldLabel>
                      <Input
                        ref={fileInputRef}
                        id="tpl-img-file"
                        type="file"
                        accept={ACCEPTED_TEMPLATE_IMAGE_MIME}
                        onChange={handleFileSelected}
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
                    {editingTemplate ? tr('Tải ảnh lên') : tr('Đính kèm ảnh')}
                  </Button>
                </div>
              </div>
            ) : null}
          </div>

          <SheetFooter className="mt-auto px-0 pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {disabledAll ? tr('Đóng') : tr('Hủy')}
            </Button>
            {!disabledAll ? (
              <Button type="submit" disabled={submitting}>
                {submitting ? <Spinner data-icon="inline-start" /> : null}
                {editingTemplate ? tr('Lưu thay đổi') : tr('Tạo mẫu ấn chỉ')}
              </Button>
            ) : null}
          </SheetFooter>
        </form>
      </SheetContent>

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
    </Sheet>
  );
}
