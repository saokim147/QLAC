import { useEffect, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { DatePicker } from '@/components/shared/date-picker';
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
import { api, ApiClientError } from '@/lib/api';
import {
  CUSTODIANS,
  getSerialSchemaLabel,
  PACKAGING_UNITS,
  SERIAL_SCHEMAS,
  todayIsoDate,
} from '@/lib/reference-data';
import type {
  ContentMode,
  CreateCertificateTemplateRequest,
  OwnershipScope,
  PublicationTemplate,
  TrackingMode,
} from '@/lib/types';

interface TemplateFormSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingTemplate: PublicationTemplate | null;
  allTemplates: PublicationTemplate[];
  hasPrintBatches: boolean;
  readOnly?: boolean;
  onSaved: () => Promise<void>;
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

export function TemplateFormSheet({
  open,
  onOpenChange,
  editingTemplate,
  allTemplates,
  hasPrintBatches,
  readOnly = false,
  onSaved,
}: TemplateFormSheetProps) {
  const [form, setForm] = useState<FormState>(() => buildInitialState(editingTemplate));
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (open) {
      setForm(buildInitialState(editingTemplate));
      setSubmitError(null);
      setFieldErrors({});
    }
  }, [open, editingTemplate]);

  const isRetired = editingTemplate?.status === 'RETIRED';
  const disabledAll = readOnly || isRetired;
  const serialConfigLocked = disabledAll || (editingTemplate != null && hasPrintBatches);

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
        await api.updateCertificateTemplate(editingTemplate.id, payload);
        toast.success(`Đã cập nhật mẫu ấn chỉ ${payload.code}.`);
      } else {
        await api.createCertificateTemplate(payload);
        toast.success(`Đã tạo mới mẫu ấn chỉ ${payload.code}.`);
      }
      await onSaved();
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
    </Sheet>
  );
}
