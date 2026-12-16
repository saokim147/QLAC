import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Eye, ImagePlus, Lock, Trash2 } from 'lucide-react';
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
import {
  useCreateCertificateTemplate,
  useDeleteCertificateTemplateImage,
  useUpdateCertificateTemplate,
  useUploadCertificateTemplateImage,
} from '@/hooks/catalog';
import {
  CUSTODIANS,
  getSerialSchemaLabel,
  PACKAGING_UNITS,
  SERIAL_SCHEMAS,
} from '@/reference-data';
import type {
  ContentMode,
  CreateCertificateTemplateRequest,
  OwnershipScope,
  PublicationTemplate,
  PublicationTemplateImage,
  TemplateImageKind,
  TrackingMode,
} from '@/types/catalog';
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
  readOnly?: boolean;
}

interface FormState {
  code: string;
  version: string;
  name: string;
  promulgationDecision: string;
  approvedAt: string;
  approvedBy: string;
  lineOfBusiness: string;
  insuredObject: string;
  insuranceProductRef: string;
  distributionUnitId: string;
  managementUnitId: string;
  ownershipScope: OwnershipScope;
  ownerUnitId: string;
  trackingMode: TrackingMode;
  serialSchemaId: string;
  plyCount: string;
  contentMode: ContentMode;
  replacesTemplateId: string;
}

function buildInitialState(template: PublicationTemplate | null): FormState {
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
      ownershipScope: 'HQ_SHARED',
      ownerUnitId: '',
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
  readOnly = false,
}: TemplateFormSheetProps) {
  const createMutation = useCreateCertificateTemplate();
  const updateMutation = useUpdateCertificateTemplate();
  const uploadImageMutation = useUploadCertificateTemplateImage();
  const deleteImageMutation = useDeleteCertificateTemplateImage();

  const [form, setForm] = useState<FormState>(() => buildInitialState(editingTemplate));
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Image management state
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
      setForm(buildInitialState(editingTemplate));
      setSubmitError(null);
      setFieldErrors({});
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
  }, [open, editingTemplate]);

  const isRetired = editingTemplate?.status === 'RETIRED';
  const disabledAll = readOnly || isRetired;
  const serialConfigLocked = disabledAll || (editingTemplate != null && hasPrintBatches);
  const imagesLocked = disabledAll || (editingTemplate != null && hasPrintBatches);

  // Active schema claims by OTHER templates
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

  const unitItems = PACKAGING_UNITS.map((u) => ({ value: String(u.id), label: u.name }));
  const scopeItems = [
    { value: 'HQ_SHARED', label: 'Dùng chung toàn hệ thống (HQ_SHARED)' },
    { value: 'BRANCH_LOCKED', label: 'Khóa theo đơn vị (BRANCH_LOCKED)' },
  ];
  const trackingItems = [
    { value: 'SERIALIZED', label: 'Quản lý theo Seri (SERIALIZED)' },
    { value: 'QUANTITY', label: 'Quản lý theo Số lượng (QUANTITY)' },
  ];
  const contentItems = [
    { value: 'WITH_CONTENT', label: 'In sẵn nội dung (WITH_CONTENT)' },
    { value: 'BLANK', label: 'Phôi trắng (BLANK)' },
  ];
  const ownerUnitItems = [
    { value: '', label: '— Chọn đơn vị sở hữu —' },
    ...CUSTODIANS.map((c) => ({ value: String(c.id), label: c.shortLabel })),
  ];
  const schemaItems = [
    { value: '', label: '— Chọn Serial Schema —' },
    ...SERIAL_SCHEMAS.map((s) => {
      const claimedBy = claimedSchemas.get(s.id);
      return {
        value: String(s.id),
        label: claimedBy
          ? `${getSerialSchemaLabel(s)} — Đang dùng bởi ${claimedBy}`
          : getSerialSchemaLabel(s),
      };
    }),
  ];
  const replacementItems = [
    { value: '', label: '— Không thay thế mẫu nào —' },
    ...allTemplates
      .filter((t) => t.id !== editingTemplate?.id)
      .map((t) => ({ value: String(t.id), label: `#${t.id} ${t.code} v${t.version} — ${t.name}` })),
  ];

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (disabledAll) return;

    setSubmitting(true);
    setSubmitError(null);
    setFieldErrors({});

    const payload: CreateCertificateTemplateRequest = {
      code: form.code,
      version: form.version.trim() === '' ? 0 : Number(form.version),
      name: form.name,
      promulgationDecision: form.promulgationDecision,
      approvedAt: form.approvedAt,
      approvedBy: form.approvedBy || null,
      lineOfBusiness: form.lineOfBusiness || null,
      insuredObject: form.insuredObject || null,
      insuranceProductRef:
        form.insuranceProductRef.trim() !== '' ? Number(form.insuranceProductRef) : null,
      distributionUnitId: Number(form.distributionUnitId),
      managementUnitId: Number(form.managementUnitId),
      ownershipScope: form.ownershipScope,
      ownerUnitId:
        form.ownershipScope === 'BRANCH_LOCKED' && form.ownerUnitId !== ''
          ? Number(form.ownerUnitId)
          : null,
      trackingMode: form.trackingMode,
      serialSchemaId:
        form.trackingMode === 'SERIALIZED' && form.serialSchemaId !== ''
          ? Number(form.serialSchemaId)
          : null,
      plyCount: form.plyCount.trim() === '' ? 0 : Number(form.plyCount),
      contentMode: form.contentMode,
      replacesTemplateId: form.replacesTemplateId !== '' ? Number(form.replacesTemplateId) : null,
    };

    try {
      if (editingTemplate) {
        await updateMutation.mutateAsync({ id: editingTemplate.id, payload });
        toast.success(`Đã cập nhật mẫu ấn chỉ ${payload.code}.`);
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
              `Đã tạo mẫu ấn chỉ ${payload.code}, nhưng ${failedCount} hình ảnh tải lên thất bại. Bạn có thể mở lại mẫu để tải bổ sung.`,
            );
          } else {
            toast.success(
              `Đã tạo mới mẫu ấn chỉ ${payload.code} kèm ${stagedImages.length} hình ảnh.`,
            );
          }
        } else {
          toast.success(`Đã tạo mới mẫu ấn chỉ ${payload.code}.`);
        }
      }
      onOpenChange(false);
    } catch (err) {
      setSubmitError(err);
      if (err instanceof ApiClientError) {
        setFieldErrors(err.fieldErrors);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleFileSelected = (e: ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0] ?? null;
    setImageError(null);
    if (selected && selected.size > MAX_TEMPLATE_IMAGE_BYTES) {
      setImageError(new Error('Dung lượng ảnh không được vượt quá 5 MB.'));
      e.target.value = '';
      setImgFile(null);
      return;
    }
    setImgFile(selected);
  };

  const handleAddOrUploadImage = async () => {
    if (!imgFile || imagesLocked) return;
    setImageError(null);

    const maxPly = Math.max(1, Number(form.plyCount) || 1);
    const parsedPly = imgKind === 'PLY' ? Number(imgPlyNumber) : null;
    if (imgKind === 'PLY') {
      if (!parsedPly || !Number.isInteger(parsedPly) || parsedPly < 1 || parsedPly > maxPly) {
        setImageError(new Error(`Liên thứ phải là số nguyên từ 1 đến ${maxPly}.`));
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
          `Mẫu đã có ảnh ${getTemplateImageLabel(imgKind)}. Vui lòng xóa ảnh cũ trước khi tải ảnh thay thế.`,
        ),
      );
      return;
    }
    if (
      imgKind === 'PLY' &&
      activeKinds.some((img) => img.kind === 'PLY' && img.plyNumber === parsedPly)
    ) {
      setImageError(
        new Error(
          `Mẫu đã có ảnh cho Liên ${parsedPly}. Vui lòng xóa ảnh cũ trước khi tải ảnh thay thế.`,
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
      toast.success('Đã tải ảnh mẫu ấn chỉ lên.');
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
      toast.success('Đã xóa ảnh mẫu ấn chỉ.');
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

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col overflow-y-auto sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>
            {editingTemplate
              ? disabledAll
                ? `Xem chi tiết mẫu ấn chỉ #${editingTemplate.id}`
                : `Sửa mẫu ấn chỉ #${editingTemplate.id}`
              : 'Thêm mới mẫu ấn chỉ'}
          </SheetTitle>
          <SheetDescription>
            {isRetired
              ? 'Mẫu ấn chỉ đã ngưng sử dụng (RETIRED) — chỉ xem thông tin.'
              : 'Khai báo quy cách theo dõi seri, số liên, phạm vi sử dụng và quyết định ban hành.'}
          </SheetDescription>
        </SheetHeader>

        <form onSubmit={handleSubmit} noValidate className="flex flex-1 flex-col gap-4 px-4 pb-4">
          <ApiErrorBanner error={submitError} />

          <FieldGroup>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Field
                className="sm:col-span-2"
                data-invalid={Boolean(fieldErrors.code) || undefined}
                data-disabled={disabledAll || undefined}
              >
                <FieldLabel htmlFor="tpl-code">Mã mẫu ấn chỉ *</FieldLabel>
                <Input
                  id="tpl-code"
                  value={form.code}
                  onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
                  disabled={disabledAll}
                  aria-invalid={Boolean(fieldErrors.code) || undefined}
                  placeholder="VD: 67/2023M"
                />
                {fieldErrors.code ? <FieldError>{fieldErrors.code}</FieldError> : null}
              </Field>

              <Field
                data-invalid={Boolean(fieldErrors.version) || undefined}
                data-disabled={disabledAll || undefined}
              >
                <FieldLabel htmlFor="tpl-version">Phiên bản *</FieldLabel>
                <Input
                  id="tpl-version"
                  type="number"
                  min={1}
                  value={form.version}
                  onChange={(e) => setForm((f) => ({ ...f, version: e.target.value }))}
                  disabled={disabledAll}
                  aria-invalid={Boolean(fieldErrors.version) || undefined}
                />
                {fieldErrors.version ? <FieldError>{fieldErrors.version}</FieldError> : null}
              </Field>
            </div>

            <Field
              data-invalid={Boolean(fieldErrors.name) || undefined}
              data-disabled={disabledAll || undefined}
            >
              <FieldLabel htmlFor="tpl-name">Tên mẫu ấn chỉ *</FieldLabel>
              <Input
                id="tpl-name"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                disabled={disabledAll}
                aria-invalid={Boolean(fieldErrors.name) || undefined}
                placeholder="VD: Giấy chứng nhận BH TNDS Xe mô tô"
              />
              {fieldErrors.name ? <FieldError>{fieldErrors.name}</FieldError> : null}
            </Field>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Field
                data-invalid={Boolean(fieldErrors.promulgationDecision) || undefined}
                data-disabled={disabledAll || undefined}
              >
                <FieldLabel htmlFor="tpl-decision">Quyết định ban hành *</FieldLabel>
                <Input
                  id="tpl-decision"
                  value={form.promulgationDecision}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, promulgationDecision: e.target.value }))
                  }
                  disabled={disabledAll}
                  aria-invalid={Boolean(fieldErrors.promulgationDecision) || undefined}
                  placeholder="VD: QĐ 67/2023"
                />
                {fieldErrors.promulgationDecision ? (
                  <FieldError>{fieldErrors.promulgationDecision}</FieldError>
                ) : null}
              </Field>

              <Field
                data-invalid={Boolean(fieldErrors.approvedAt) || undefined}
                data-disabled={disabledAll || undefined}
              >
                <FieldLabel htmlFor="tpl-approved-at">Ngày duyệt *</FieldLabel>
                <DatePicker
                  id="tpl-approved-at"
                  value={form.approvedAt}
                  onValueChange={(approvedAt) => setForm((f) => ({ ...f, approvedAt }))}
                  disabled={disabledAll}
                  aria-invalid={Boolean(fieldErrors.approvedAt) || undefined}
                />
                {fieldErrors.approvedAt ? <FieldError>{fieldErrors.approvedAt}</FieldError> : null}
              </Field>

              <Field data-disabled={disabledAll || undefined}>
                <FieldLabel htmlFor="tpl-approved-by">Người duyệt</FieldLabel>
                <Input
                  id="tpl-approved-by"
                  value={form.approvedBy}
                  onChange={(e) => setForm((f) => ({ ...f, approvedBy: e.target.value }))}
                  disabled={disabledAll}
                  placeholder="VD: Ban TGĐ"
                />
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Field data-disabled={disabledAll || undefined}>
                <FieldLabel htmlFor="tpl-lob">Nghiệp vụ bảo hiểm</FieldLabel>
                <Input
                  id="tpl-lob"
                  value={form.lineOfBusiness}
                  onChange={(e) => setForm((f) => ({ ...f, lineOfBusiness: e.target.value }))}
                  disabled={disabledAll}
                  placeholder="VD: BH XeCG, BHCN"
                />
              </Field>

              <Field data-disabled={disabledAll || undefined}>
                <FieldLabel htmlFor="tpl-insured-obj">Đối tượng bảo hiểm</FieldLabel>
                <Input
                  id="tpl-insured-obj"
                  value={form.insuredObject}
                  onChange={(e) => setForm((f) => ({ ...f, insuredObject: e.target.value }))}
                  disabled={disabledAll}
                  placeholder="VD: Xe gắn máy"
                />
              </Field>

              <Field data-disabled={disabledAll || undefined}>
                <FieldLabel htmlFor="tpl-product-ref">Mã SP tham chiếu</FieldLabel>
                <Input
                  id="tpl-product-ref"
                  type="number"
                  value={form.insuranceProductRef}
                  onChange={(e) => setForm((f) => ({ ...f, insuranceProductRef: e.target.value }))}
                  disabled={disabledAll}
                  placeholder="Tùy chọn"
                />
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field
                data-invalid={Boolean(fieldErrors.distributionUnitId) || undefined}
                data-disabled={disabledAll || undefined}
              >
                <FieldLabel>Đơn vị phân phối *</FieldLabel>
                <Select
                  items={unitItems}
                  value={form.distributionUnitId}
                  onValueChange={(v) => {
                    if (v) setForm((f) => ({ ...f, distributionUnitId: v }));
                  }}
                  disabled={disabledAll}
                >
                  <SelectTrigger aria-label="Đơn vị phân phối" className="w-full">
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
                {fieldErrors.distributionUnitId ? (
                  <FieldError>{fieldErrors.distributionUnitId}</FieldError>
                ) : null}
              </Field>

              <Field
                data-invalid={Boolean(fieldErrors.managementUnitId) || undefined}
                data-disabled={disabledAll || undefined}
              >
                <FieldLabel>Đơn vị quản lý *</FieldLabel>
                <Select
                  items={unitItems}
                  value={form.managementUnitId}
                  onValueChange={(v) => {
                    if (v) setForm((f) => ({ ...f, managementUnitId: v }));
                  }}
                  disabled={disabledAll}
                >
                  <SelectTrigger aria-label="Đơn vị quản lý" className="w-full">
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
                {fieldErrors.managementUnitId ? (
                  <FieldError>{fieldErrors.managementUnitId}</FieldError>
                ) : null}
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field
                data-invalid={Boolean(fieldErrors.ownershipScope) || undefined}
                data-disabled={disabledAll || undefined}
              >
                <FieldLabel>Phạm vi sở hữu *</FieldLabel>
                <Select
                  items={scopeItems}
                  value={form.ownershipScope}
                  onValueChange={(v) => {
                    if (v === 'HQ_SHARED' || v === 'BRANCH_LOCKED') {
                      setForm((f) => ({
                        ...f,
                        ownershipScope: v,
                        ownerUnitId: v === 'HQ_SHARED' ? '' : f.ownerUnitId || '2',
                      }));
                    }
                  }}
                  disabled={disabledAll}
                >
                  <SelectTrigger aria-label="Phạm vi sở hữu" className="w-full">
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
                {fieldErrors.ownershipScope ? (
                  <FieldError>{fieldErrors.ownershipScope}</FieldError>
                ) : null}
              </Field>

              {form.ownershipScope === 'BRANCH_LOCKED' ? (
                <Field
                  data-invalid={Boolean(fieldErrors.ownerUnitId) || undefined}
                  data-disabled={disabledAll || undefined}
                >
                  <FieldLabel>Đơn vị sở hữu *</FieldLabel>
                  <Select
                    items={ownerUnitItems}
                    value={form.ownerUnitId}
                    onValueChange={(v) => setForm((f) => ({ ...f, ownerUnitId: v ?? '' }))}
                    disabled={disabledAll}
                  >
                    <SelectTrigger aria-label="Đơn vị sở hữu" className="w-full">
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
                  {fieldErrors.ownerUnitId ? (
                    <FieldError>{fieldErrors.ownerUnitId}</FieldError>
                  ) : null}
                </Field>
              ) : null}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field
                data-invalid={Boolean(fieldErrors.trackingMode) || undefined}
                data-disabled={serialConfigLocked || undefined}
              >
                <FieldLabel>Cách theo dõi *</FieldLabel>
                <Select
                  items={trackingItems}
                  value={form.trackingMode}
                  onValueChange={(v) => {
                    if (v === 'SERIALIZED' || v === 'QUANTITY') {
                      setForm((f) => ({
                        ...f,
                        trackingMode: v,
                        serialSchemaId: v === 'QUANTITY' ? '' : f.serialSchemaId || '1',
                      }));
                    }
                  }}
                  disabled={serialConfigLocked}
                >
                  <SelectTrigger
                    aria-label="Cách theo dõi"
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
                {editingTemplate && hasPrintBatches ? (
                  <FieldDescription>
                    Đã phát sinh lô in — không thể thay đổi cách theo dõi hoặc Serial Schema.
                  </FieldDescription>
                ) : null}
                {fieldErrors.trackingMode ? (
                  <FieldError>{fieldErrors.trackingMode}</FieldError>
                ) : null}
              </Field>

              {form.trackingMode === 'SERIALIZED' ? (
                <Field
                  data-invalid={Boolean(fieldErrors.serialSchemaId) || undefined}
                  data-disabled={serialConfigLocked || undefined}
                >
                  <FieldLabel>Serial Schema *</FieldLabel>
                  <Select
                    items={schemaItems}
                    value={form.serialSchemaId}
                    onValueChange={(v) => setForm((f) => ({ ...f, serialSchemaId: v ?? '' }))}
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
                  {fieldErrors.serialSchemaId ? (
                    <FieldError>{fieldErrors.serialSchemaId}</FieldError>
                  ) : null}
                </Field>
              ) : null}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Field
                data-invalid={Boolean(fieldErrors.plyCount) || undefined}
                data-disabled={disabledAll || undefined}
              >
                <FieldLabel htmlFor="tpl-ply-count">Số liên *</FieldLabel>
                <Input
                  id="tpl-ply-count"
                  type="number"
                  min={1}
                  value={form.plyCount}
                  onChange={(e) => setForm((f) => ({ ...f, plyCount: e.target.value }))}
                  disabled={disabledAll}
                  aria-invalid={Boolean(fieldErrors.plyCount) || undefined}
                />
                {fieldErrors.plyCount ? <FieldError>{fieldErrors.plyCount}</FieldError> : null}
              </Field>

              <Field
                data-invalid={Boolean(fieldErrors.contentMode) || undefined}
                data-disabled={disabledAll || undefined}
              >
                <FieldLabel>Kiểu nội dung *</FieldLabel>
                <Select
                  items={contentItems}
                  value={form.contentMode}
                  onValueChange={(v) => {
                    if (v === 'WITH_CONTENT' || v === 'BLANK') {
                      setForm((f) => ({ ...f, contentMode: v }));
                    }
                  }}
                  disabled={disabledAll}
                >
                  <SelectTrigger aria-label="Kiểu nội dung" className="w-full">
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
                {fieldErrors.contentMode ? (
                  <FieldError>{fieldErrors.contentMode}</FieldError>
                ) : null}
              </Field>

              <Field
                data-invalid={Boolean(fieldErrors.replacesTemplateId) || undefined}
                data-disabled={disabledAll || undefined}
              >
                <FieldLabel>Thay thế mẫu</FieldLabel>
                <Select
                  items={replacementItems}
                  value={form.replacesTemplateId}
                  onValueChange={(v) => setForm((f) => ({ ...f, replacesTemplateId: v ?? '' }))}
                  disabled={disabledAll}
                >
                  <SelectTrigger aria-label="Thay thế mẫu" className="w-full">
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
                {fieldErrors.replacesTemplateId ? (
                  <FieldError>{fieldErrors.replacesTemplateId}</FieldError>
                ) : null}
              </Field>
            </div>
          </FieldGroup>

          <div className="flex flex-col gap-3 rounded-lg border bg-muted/20 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-medium">Hình ảnh mẫu ấn chỉ</h3>
                <p className="text-xs text-muted-foreground">
                  Lưu ảnh mặt trước, mặt sau, các liên hoặc mẫu đối chiếu (PNG, JPEG, WebP · tối đa 5 MB).
                </p>
              </div>
              {imagesLocked ? (
                <Badge variant="secondary" className="gap-1">
                  <Lock className="size-3" />
                  {isRetired
                    ? 'Đã ngưng sử dụng'
                    : hasPrintBatches
                      ? 'Đã khóa sau khi in'
                      : 'Chế độ chỉ xem'}
                </Badge>
              ) : null}
            </div>

            <ApiErrorBanner error={imageError} />

            {editingTemplate ? (
              existingImages.length === 0 ? (
                <p className="py-2 text-xs text-muted-foreground">
                  Mẫu ấn chỉ này chưa có hình ảnh đính kèm.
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
                          title="Xem phóng to"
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
                            aria-label={`Xóa ảnh ${getTemplateImageLabel(img.kind, img.plyNumber)}`}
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
                        {img.file.name} (sẽ tải lên khi tạo mẫu)
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Bỏ ảnh ${img.file.name}`}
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
                    <FieldLabel>Phân loại ảnh</FieldLabel>
                    <Select
                      items={TEMPLATE_IMAGE_KIND_ITEMS.map((i) => ({
                        value: i.value,
                        label: i.label,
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
                      <SelectTrigger aria-label="Phân loại ảnh" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent alignItemWithTrigger={false}>
                        <SelectGroup>
                          {TEMPLATE_IMAGE_KIND_ITEMS.map((item) => (
                            <SelectItem key={item.value} value={item.value}>
                              {item.label}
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
                      <FieldLabel htmlFor="tpl-img-ply-number">Liên thứ *</FieldLabel>
                      <Input
                        id="tpl-img-ply-number"
                        type="number"
                        min={1}
                        max={Math.max(1, Number(form.plyCount) || 1)}
                        value={imgPlyNumber}
                        onChange={(e) => setImgPlyNumber(e.target.value)}
                      />
                    </Field>
                  </div>
                ) : null}

                <div className={imgKind === 'PLY' ? 'sm:col-span-6' : 'sm:col-span-7'}>
                  <Field>
                    <FieldLabel htmlFor="tpl-img-caption">Ghi chú ảnh</FieldLabel>
                    <Input
                      id="tpl-img-caption"
                      value={imgCaption}
                      onChange={(e) => setImgCaption(e.target.value)}
                      placeholder="VD: Bản mẫu ban hành kèm QĐ"
                    />
                  </Field>
                </div>

                <div className="flex flex-col gap-2 sm:col-span-12 sm:flex-row sm:items-end">
                  <div className="flex-1">
                    <Field>
                      <FieldLabel htmlFor="tpl-img-file">Tệp hình ảnh</FieldLabel>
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
                    {editingTemplate ? 'Tải ảnh lên' : 'Đính kèm ảnh'}
                  </Button>
                </div>
              </div>
            ) : null}
          </div>

          <SheetFooter className="mt-auto px-0 pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {disabledAll ? 'Đóng' : 'Hủy'}
            </Button>
            {!disabledAll ? (
              <Button type="submit" disabled={submitting}>
                {submitting ? <Spinner data-icon="inline-start" /> : null}
                {editingTemplate ? 'Lưu thay đổi' : 'Tạo mẫu ấn chỉ'}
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
