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
import { ApiClientError } from '@/api/client';
import { useCreatePrintBatch, useUpdatePrintBatch } from '@/hooks/catalog';
import { getSerialSchema, PACKAGING_UNITS, PRINTERS } from '@/reference-data';
import type { PrintBatch, PublicationTemplate, WritePrintBatchRequest } from '@/types/catalog';
import { todayIsoDate } from '@/utils/date';
import { describeSerialPattern } from '@/utils/serial-range';

interface BatchFormSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingBatch: PrintBatch | null;
  templates: PublicationTemplate[];
  readOnly?: boolean;
}

interface BatchFormState {
  templateId: string;
  printerId: string;
  printedOn: string;
  quantity: string;
  quantityUnitId: string;
  unitCost: string;
  currency: string;
  serialFrom: string;
  serialTo: string;
}

function buildInitialState(
  batch: PrintBatch | null,
  activeTemplates: PublicationTemplate[],
): BatchFormState {
  if (!batch) {
    const defaultTpl = activeTemplates[0];
    return {
      templateId: defaultTpl ? String(defaultTpl.id) : '',
      printerId: '1',
      printedOn: todayIsoDate(),
      quantity: '100',
      quantityUnitId: defaultTpl ? String(defaultTpl.distributionUnitId) : '1',
      unitCost: '5000',
      currency: 'VND',
      serialFrom: '',
      serialTo: '',
    };
  }
  return {
    templateId: batch.templateId != null ? String(batch.templateId) : '',
    printerId: String(batch.printerId),
    printedOn: batch.printedOn,
    quantity: String(batch.quantity),
    quantityUnitId: String(batch.quantityUnitId),
    unitCost: String(batch.unitCost),
    currency: batch.currency,
    serialFrom: batch.serialFrom ?? '',
    serialTo: batch.serialTo ?? '',
  };
}

export function BatchFormSheet({
  open,
  onOpenChange,
  editingBatch,
  templates,
  readOnly = false,
}: BatchFormSheetProps) {
  const createMutation = useCreatePrintBatch();
  const updateMutation = useUpdatePrintBatch();
  const selectableTemplates = templates.filter(
    (t) => t.status === 'ACTIVE' || t.id === editingBatch?.templateId,
  );

  const [form, setForm] = useState<BatchFormState>(() =>
    buildInitialState(editingBatch, selectableTemplates),
  );
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (open) {
      setForm(buildInitialState(editingBatch, selectableTemplates));
      setSubmitError(null);
      setFieldErrors({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingBatch]);

  const selectedTemplate = templates.find((t) => String(t.id) === form.templateId) ?? null;
  const isSerialized = selectedTemplate?.certificateDetail?.trackingMode === 'SERIALIZED';
  const schema = getSerialSchema(selectedTemplate?.certificateDetail?.serialSchemaId);

  const templateItems = [
    { value: '', label: '— Chọn mẫu ấn chỉ —' },
    ...selectableTemplates.map((t) => ({
      value: String(t.id),
      label: `${t.code} v${t.version} — ${t.name} (${t.certificateDetail?.trackingMode ?? ''})`,
    })),
  ];
  const printerItems = PRINTERS.map((p) => ({
    value: String(p.id),
    label: `#${p.id} ${p.name}`,
  }));
  const unitItems = PACKAGING_UNITS.map((u) => ({ value: String(u.id), label: u.name }));

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (readOnly) return;

    setSubmitting(true);
    setSubmitError(null);
    setFieldErrors({});

    const payload: WritePrintBatchRequest = {
      templateId: form.templateId !== '' ? Number(form.templateId) : null,
      printerId: Number(form.printerId),
      printedOn: form.printedOn,
      quantity: form.quantity.trim() === '' ? 0 : Number(form.quantity),
      quantityUnitId: Number(form.quantityUnitId),
      unitCost: form.unitCost.trim() === '' ? -1 : Number(form.unitCost),
      currency: form.currency,
      serialFrom: isSerialized ? form.serialFrom : null,
      serialTo: isSerialized ? form.serialTo : null,
    };

    try {
      if (editingBatch) {
        await updateMutation.mutateAsync({ id: editingBatch.id, payload });
        toast.success(`Đã cập nhật lô in #${editingBatch.id}.`);
      } else {
        const newId = await createMutation.mutateAsync(payload);
        toast.success(`Đã ghi nhận lô in #${newId}.`);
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

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col overflow-y-auto sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>
            {editingBatch
              ? readOnly
                ? `Chi tiết lô in #${editingBatch.id}`
                : `Sửa lô in #${editingBatch.id}`
              : 'Thêm lô in ấn chỉ'}
          </SheetTitle>
          <SheetDescription>
            Ghi nhận lô in đã hoàn thành từ nhà in để làm nguồn cho phiếu nhập kho.
          </SheetDescription>
        </SheetHeader>

        <form onSubmit={handleSubmit} noValidate className="flex flex-1 flex-col gap-4 px-4 pb-4">
          <ApiErrorBanner error={submitError} />

          <FieldGroup>
            <Field
              data-invalid={Boolean(fieldErrors.templateId) || undefined}
              data-disabled={readOnly || undefined}
            >
              <FieldLabel>Mẫu ấn chỉ *</FieldLabel>
              <Select
                items={templateItems}
                value={form.templateId}
                onValueChange={(v) => {
                  const nextId = v ?? '';
                  const tpl = templates.find((t) => String(t.id) === nextId);
                  setForm((f) => ({
                    ...f,
                    templateId: nextId,
                    quantityUnitId: tpl ? String(tpl.distributionUnitId) : f.quantityUnitId,
                    serialFrom:
                      tpl?.certificateDetail?.trackingMode === 'SERIALIZED' ? f.serialFrom : '',
                    serialTo:
                      tpl?.certificateDetail?.trackingMode === 'SERIALIZED' ? f.serialTo : '',
                  }));
                }}
                disabled={readOnly}
              >
                <SelectTrigger aria-label="Mẫu ấn chỉ" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  <SelectGroup>
                    {templateItems.map((i) => (
                      <SelectItem key={i.value || 'empty'} value={i.value}>
                        {i.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              {fieldErrors.templateId ? <FieldError>{fieldErrors.templateId}</FieldError> : null}
            </Field>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field
                data-invalid={Boolean(fieldErrors.printerId) || undefined}
                data-disabled={readOnly || undefined}
              >
                <FieldLabel>Nhà in *</FieldLabel>
                <Select
                  items={printerItems}
                  value={form.printerId}
                  onValueChange={(v) => v && setForm((f) => ({ ...f, printerId: v }))}
                  disabled={readOnly}
                >
                  <SelectTrigger aria-label="Nhà in" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    <SelectGroup>
                      {printerItems.map((i) => (
                        <SelectItem key={i.value} value={i.value}>
                          {i.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                {fieldErrors.printerId ? <FieldError>{fieldErrors.printerId}</FieldError> : null}
              </Field>

              <Field
                data-invalid={Boolean(fieldErrors.printedOn) || undefined}
                data-disabled={readOnly || undefined}
              >
                <FieldLabel htmlFor="batch-printed-on">Ngày in *</FieldLabel>
                <DatePicker
                  id="batch-printed-on"
                  value={form.printedOn}
                  onValueChange={(printedOn) => setForm((f) => ({ ...f, printedOn }))}
                  disabled={readOnly}
                  aria-invalid={Boolean(fieldErrors.printedOn) || undefined}
                />
                {fieldErrors.printedOn ? <FieldError>{fieldErrors.printedOn}</FieldError> : null}
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field
                data-invalid={Boolean(fieldErrors.quantity) || undefined}
                data-disabled={readOnly || undefined}
              >
                <FieldLabel htmlFor="batch-quantity">Số lượng *</FieldLabel>
                <Input
                  id="batch-quantity"
                  type="number"
                  min={1}
                  value={form.quantity}
                  onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))}
                  disabled={readOnly}
                  aria-invalid={Boolean(fieldErrors.quantity) || undefined}
                />
                {fieldErrors.quantity ? <FieldError>{fieldErrors.quantity}</FieldError> : null}
              </Field>

              <Field
                data-invalid={Boolean(fieldErrors.quantityUnitId) || undefined}
                data-disabled={readOnly || undefined}
              >
                <FieldLabel>Đơn vị tính *</FieldLabel>
                <Select
                  items={unitItems}
                  value={form.quantityUnitId}
                  onValueChange={(v) => v && setForm((f) => ({ ...f, quantityUnitId: v }))}
                  disabled={readOnly}
                >
                  <SelectTrigger aria-label="Đơn vị tính" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    <SelectGroup>
                      {unitItems.map((i) => (
                        <SelectItem key={i.value} value={i.value}>
                          {i.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                {fieldErrors.quantityUnitId ? (
                  <FieldError>{fieldErrors.quantityUnitId}</FieldError>
                ) : null}
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Field
                className="sm:col-span-2"
                data-invalid={Boolean(fieldErrors.unitCost) || undefined}
                data-disabled={readOnly || undefined}
              >
                <FieldLabel htmlFor="batch-unit-cost">Đơn giá in *</FieldLabel>
                <Input
                  id="batch-unit-cost"
                  type="number"
                  min={0}
                  step="any"
                  value={form.unitCost}
                  onChange={(e) => setForm((f) => ({ ...f, unitCost: e.target.value }))}
                  disabled={readOnly}
                  aria-invalid={Boolean(fieldErrors.unitCost) || undefined}
                />
                {fieldErrors.unitCost ? <FieldError>{fieldErrors.unitCost}</FieldError> : null}
              </Field>

              <Field
                data-invalid={Boolean(fieldErrors.currency) || undefined}
                data-disabled={readOnly || undefined}
              >
                <FieldLabel htmlFor="batch-currency">Tiền tệ (3 ký tự) *</FieldLabel>
                <Input
                  id="batch-currency"
                  value={form.currency}
                  onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value }))}
                  disabled={readOnly}
                  aria-invalid={Boolean(fieldErrors.currency) || undefined}
                  placeholder="VND"
                />
                {fieldErrors.currency ? <FieldError>{fieldErrors.currency}</FieldError> : null}
              </Field>
            </div>

            {isSerialized ? (
              <div className="flex flex-col gap-3 rounded-lg border bg-muted/30 p-3">
                {schema ? (
                  <p className="text-xs text-muted-foreground" data-testid="batch-schema-hint">
                    Định dạng seri mẫu: <span className="font-mono font-medium">{describeSerialPattern(schema)}</span>
                  </p>
                ) : null}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field
                    data-invalid={Boolean(fieldErrors.serialFrom) || undefined}
                    data-disabled={readOnly || undefined}
                  >
                    <FieldLabel htmlFor="batch-serial-from">Từ seri *</FieldLabel>
                    <Input
                      id="batch-serial-from"
                      value={form.serialFrom}
                      onChange={(e) => setForm((f) => ({ ...f, serialFrom: e.target.value }))}
                      disabled={readOnly}
                      aria-invalid={Boolean(fieldErrors.serialFrom) || undefined}
                      placeholder={schema?.example ?? '250000001'}
                    />
                    {fieldErrors.serialFrom ? (
                      <FieldError>{fieldErrors.serialFrom}</FieldError>
                    ) : null}
                  </Field>

                  <Field
                    data-invalid={Boolean(fieldErrors.serialTo) || undefined}
                    data-disabled={readOnly || undefined}
                  >
                    <FieldLabel htmlFor="batch-serial-to">Đến seri *</FieldLabel>
                    <Input
                      id="batch-serial-to"
                      value={form.serialTo}
                      onChange={(e) => setForm((f) => ({ ...f, serialTo: e.target.value }))}
                      disabled={readOnly}
                      aria-invalid={Boolean(fieldErrors.serialTo) || undefined}
                      placeholder={schema?.example ?? '250002000'}
                    />
                    {fieldErrors.serialTo ? <FieldError>{fieldErrors.serialTo}</FieldError> : null}
                  </Field>
                </div>
              </div>
            ) : (
              <FieldDescription>
                Mẫu quản lý theo số lượng (QUANTITY) không sử dụng dải seri.
              </FieldDescription>
            )}
          </FieldGroup>

          <SheetFooter className="mt-auto px-0 pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {readOnly ? 'Đóng' : 'Hủy'}
            </Button>
            {!readOnly ? (
              <Button type="submit" disabled={submitting}>
                {submitting ? <Spinner data-icon="inline-start" /> : null}
                {editingBatch ? 'Lưu lô in' : 'Ghi nhận lô in'}
              </Button>
            ) : null}
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
