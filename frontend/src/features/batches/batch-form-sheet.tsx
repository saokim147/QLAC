import { useEffect, useMemo, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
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
  SheetBody,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Spinner } from '@/components/ui/spinner';
import { ApiClientError } from '@/api/client';
import { useTranslate } from '@/i18n/translate';
import { useCanEditTemplate } from '@/hooks/auth';
import { useAllPrintBatches, useCreatePrintBatch, useUpdatePrintBatch } from '@/hooks/catalog';
import { getSerialSchema, PACKAGING_UNITS } from '@/reference-data';
import {
  buildPrintBatchFormSchema,
  type PrintBatchFormValues,
} from '@/schema/printBatchFormSchema';
import type {
  PrintBatch,
  Printer as CatalogPrinter,
  PublicationTemplate,
  WritePrintBatchRequest,
} from '@/types/catalog';
import { applyServerFieldErrors } from '@/utils/form-errors';
import { todayIsoDate } from '@/utils/date';
import { describeSerialPattern } from '@/utils/serial-range';
import { suggestBatchSerialFrom, suggestBatchSerialTo } from './batch-serial-suggestions';

interface BatchFormSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingBatch: PrintBatch | null;
  templates: PublicationTemplate[];
  printers: CatalogPrinter[];
  readOnly?: boolean;
}

function countingUnitId(template: PublicationTemplate): number {
  return template.certificateDetail?.trackingMode === 'QUANTITY'
    ? template.managementUnitId
    : template.distributionUnitId;
}

function buildInitialValues(
  batch: PrintBatch | null,
  activeTemplates: PublicationTemplate[],
  activePrinters: CatalogPrinter[],
): PrintBatchFormValues {
  if (!batch) {
    const defaultTpl = activeTemplates[0];
    const defaultPrinter = activePrinters[0];
    return {
      templateId: defaultTpl ? String(defaultTpl.id) : '',
      printerId: defaultPrinter ? String(defaultPrinter.id) : '',
      printedOn: todayIsoDate(),
      quantity: '100',
      quantityUnitId: defaultTpl ? String(countingUnitId(defaultTpl)) : '1',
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
  printers,
  readOnly = false,
}: BatchFormSheetProps) {
  const tr = useTranslate();
  const createMutation = useCreatePrintBatch();
  const updateMutation = useUpdatePrintBatch();
  const canEditTemplate = useCanEditTemplate();
  const selectableTemplates = templates.filter(
    (t) => (t.status === 'ACTIVE' && canEditTemplate(t)) || t.id === editingBatch?.templateId,
  );
  const selectablePrinters = printers.filter(
    (p) => p.status === 'ACTIVE' || p.id === editingBatch?.printerId,
  );

  const resolverSchema = useMemo(() => buildPrintBatchFormSchema(templates), [templates]);

  const form = useForm<PrintBatchFormValues>({
    resolver: zodResolver(resolverSchema),
    defaultValues: buildInitialValues(editingBatch, selectableTemplates, selectablePrinters),
  });
  const errors = form.formState.errors;

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);

  const templateId = form.watch('templateId');
  const selectedTemplate = templates.find((t) => String(t.id) === templateId) ?? null;
  const isSerialized = selectedTemplate?.certificateDetail?.trackingMode === 'SERIALIZED';
  const schema = getSerialSchema(selectedTemplate?.certificateDetail?.serialSchemaId);

  useEffect(() => {
    if (open) {
      form.reset(buildInitialValues(editingBatch, selectableTemplates, selectablePrinters));
      setSubmitError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingBatch]);

  const suggestsSerials = open && !editingBatch;
  const { data: printBatches } = useAllPrintBatches(suggestsSerials);
  const typedSerials = useRef({ from: false, to: false });

  const refreshSerials = () => {
    const values = form.getValues();
    const detail = templates.find((t) => String(t.id) === values.templateId)?.certificateDetail;
    const serialSchema = getSerialSchema(detail?.serialSchemaId);
    if (!suggestsSerials || !printBatches || !serialSchema || detail?.trackingMode !== 'SERIALIZED') return;

    const templateBatches = printBatches.filter((b) => String(b.templateId) === values.templateId);
    const serialFrom = typedSerials.current.from
      ? values.serialFrom
      : suggestBatchSerialFrom(templateBatches, serialSchema);
    form.setValue('serialFrom', serialFrom);
    if (!typedSerials.current.to) {
      form.setValue(
        'serialTo',
        suggestBatchSerialTo(templateBatches, serialSchema, serialFrom, values.quantity, values.quantityUnitId),
      );
    }
    form.clearErrors(['serialFrom', 'serialTo']);
  };

  useEffect(() => {
    if (open) typedSerials.current = { from: false, to: false };
  }, [open, editingBatch]);

  useEffect(() => {
    refreshSerials();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suggestsSerials, printBatches]);

  const defaultPrinterId = selectablePrinters[0]?.id;

  useEffect(() => {
    if (open && !editingBatch && defaultPrinterId != null && !form.getValues('printerId')) {
      form.setValue('printerId', String(defaultPrinterId));
    }
  }, [open, editingBatch, defaultPrinterId, form]);

  const templateItems = [
    { value: '', label: tr('Chọn mẫu') },
    ...selectableTemplates.map((t) => ({
      value: String(t.id),
      label: `${t.code} v${t.version} — ${t.name}`,
    })),
  ];
  const printerItems = selectablePrinters.map((p) => ({
    value: String(p.id),
    label: `#${p.id} ${p.name}${p.status === 'RETIRED' ? tr(' (đã ngưng)') : ''}`,
  }));
  const unitItems = PACKAGING_UNITS.map((u) => ({ value: String(u.id), label: tr(u.name) }));

  const handleValidSubmit = async (values: PrintBatchFormValues) => {
    if (readOnly) return;

    setSubmitting(true);
    setSubmitError(null);

    const payload: WritePrintBatchRequest = {
      templateId: values.templateId !== '' ? Number(values.templateId) : null,
      printerId: Number(values.printerId),
      printedOn: values.printedOn,
      quantity: Number(values.quantity),
      quantityUnitId: Number(values.quantityUnitId),
      unitCost: Number(values.unitCost),
      currency: values.currency,
      serialFrom: isSerialized ? values.serialFrom : null,
      serialTo: isSerialized ? values.serialTo : null,
    };

    try {
      if (editingBatch) {
        await updateMutation.mutateAsync({ id: editingBatch.id, payload });
        toast.success(tr('Đã cập nhật lô in #{id}.', { id: editingBatch.id }));
      } else {
        const newId = await createMutation.mutateAsync(payload);
        toast.success(tr('Đã thêm lô in #{newId}.', { newId }));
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

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="data-[side=right]:sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>
            {editingBatch
              ? readOnly
                ? tr('Lô in #{id}', { id: editingBatch.id })
                : tr('Sửa lô in #{id}', { id: editingBatch.id })
              : tr('Thêm lô in')}
          </SheetTitle>
        </SheetHeader>

        <form onSubmit={form.handleSubmit(handleValidSubmit)} noValidate className="flex min-h-0 flex-1 flex-col">
          <SheetBody>
            <ApiErrorBanner error={submitError} />

            <FieldGroup>
              <Field
                data-invalid={Boolean(errors.templateId) || undefined}
                data-disabled={readOnly || undefined}
              >
                <FieldLabel>{tr('Mẫu ấn chỉ')} *</FieldLabel>
                <Controller
                  control={form.control}
                  name="templateId"
                  render={({ field }) => (
                    <Select
                      items={templateItems}
                      value={field.value}
                      onValueChange={(v) => {
                        const nextId = v ?? '';
                        const tpl = templates.find((t) => String(t.id) === nextId);
                        form.setValue(
                          'quantityUnitId',
                          tpl ? String(countingUnitId(tpl)) : form.getValues('quantityUnitId'),
                        );
                        if (tpl?.certificateDetail?.trackingMode !== 'SERIALIZED') {
                          form.setValue('serialFrom', '');
                          form.setValue('serialTo', '');
                        }
                        field.onChange(nextId);
                        typedSerials.current = { from: false, to: false };
                        refreshSerials();
                      }}
                      disabled={readOnly}
                    >
                      <SelectTrigger aria-label={tr('Mẫu ấn chỉ')} className="w-full">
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
                  )}
                />
                {errors.templateId ? <FieldError>{errors.templateId.message}</FieldError> : null}
              </Field>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field
                  data-invalid={Boolean(errors.printerId) || undefined}
                  data-disabled={readOnly || undefined}
                >
                  <FieldLabel>{tr('Nhà in')} *</FieldLabel>
                  <Controller
                    control={form.control}
                    name="printerId"
                    render={({ field }) => (
                      <Select
                        items={printerItems}
                        value={field.value}
                        onValueChange={(v) => v && field.onChange(v)}
                        disabled={readOnly}
                      >
                        <SelectTrigger aria-label={tr('Nhà in')} className="w-full">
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
                    )}
                  />
                  {errors.printerId ? <FieldError>{errors.printerId.message}</FieldError> : null}
                </Field>

                <Field
                  data-invalid={Boolean(errors.printedOn) || undefined}
                  data-disabled={readOnly || undefined}
                >
                  <FieldLabel htmlFor="batch-printed-on">{tr('Ngày in')} *</FieldLabel>
                  <Controller
                    control={form.control}
                    name="printedOn"
                    render={({ field }) => (
                      <DatePicker
                        id="batch-printed-on"
                        value={field.value}
                        onValueChange={field.onChange}
                        disabled={readOnly}
                        aria-invalid={Boolean(errors.printedOn) || undefined}
                      />
                    )}
                  />
                  {errors.printedOn ? <FieldError>{errors.printedOn.message}</FieldError> : null}
                </Field>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field
                  data-invalid={Boolean(errors.quantity) || undefined}
                  data-disabled={readOnly || undefined}
                >
                  <FieldLabel htmlFor="batch-quantity">{tr('Số lượng')} *</FieldLabel>
                  <Input
                    id="batch-quantity"
                    type="number"
                    min={1}
                    {...form.register('quantity', { onChange: refreshSerials })}
                    disabled={readOnly}
                    aria-invalid={Boolean(errors.quantity) || undefined}
                  />
                  {errors.quantity ? <FieldError>{errors.quantity.message}</FieldError> : null}
                </Field>

                <Field
                  data-invalid={Boolean(errors.quantityUnitId) || undefined}
                  data-disabled={readOnly || undefined}
                >
                  <FieldLabel>{tr('Đơn vị tính')} *</FieldLabel>
                  <Controller
                    control={form.control}
                    name="quantityUnitId"
                    render={({ field }) => (
                      <Select
                        items={unitItems}
                        value={field.value}
                        onValueChange={(v) => {
                          if (!v) return;
                          field.onChange(v);
                          refreshSerials();
                        }}
                        disabled={readOnly}
                      >
                        <SelectTrigger aria-label={tr('Đơn vị tính')} className="w-full">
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
                    )}
                  />
                  {errors.quantityUnitId ? (
                    <FieldError>{errors.quantityUnitId.message}</FieldError>
                  ) : null}
                </Field>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Field
                  className="sm:col-span-2"
                  data-invalid={Boolean(errors.unitCost) || undefined}
                  data-disabled={readOnly || undefined}
                >
                  <FieldLabel htmlFor="batch-unit-cost">{tr('Đơn giá in')} *</FieldLabel>
                  <Input
                    id="batch-unit-cost"
                    type="number"
                    min={0}
                    step="any"
                    {...form.register('unitCost')}
                    disabled={readOnly}
                    aria-invalid={Boolean(errors.unitCost) || undefined}
                  />
                  {errors.unitCost ? <FieldError>{errors.unitCost.message}</FieldError> : null}
                </Field>

                <Field
                  data-invalid={Boolean(errors.currency) || undefined}
                  data-disabled={readOnly || undefined}
                >
                  <FieldLabel htmlFor="batch-currency">{tr('Tiền tệ')} *</FieldLabel>
                  <Input
                    id="batch-currency"
                    {...form.register('currency')}
                    disabled={readOnly}
                    aria-invalid={Boolean(errors.currency) || undefined}
                    placeholder="VND"
                  />
                  {errors.currency ? <FieldError>{errors.currency.message}</FieldError> : null}
                </Field>
              </div>

              {isSerialized ? (
                <div className="flex flex-col gap-3 rounded-2xl bg-muted/60 p-3">
                  {schema ? (
                    <p className="text-xs text-muted-foreground" data-testid="batch-schema-hint">
                      {tr('Định dạng seri')}: <span className="font-mono font-medium">{describeSerialPattern(schema)}</span>
                    </p>
                  ) : null}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field
                      data-invalid={Boolean(errors.serialFrom) || undefined}
                      data-disabled={readOnly || undefined}
                    >
                      <FieldLabel htmlFor="batch-serial-from">{tr('Từ seri')} *</FieldLabel>
                      <Input
                        id="batch-serial-from"
                        {...form.register('serialFrom', {
                          onChange: () => {
                            typedSerials.current.from = true;
                            refreshSerials();
                          },
                          onBlur: () => {
                            if (form.getValues('serialFrom').trim() !== '') return;
                            typedSerials.current.from = false;
                            refreshSerials();
                          },
                        })}
                        disabled={readOnly}
                        aria-invalid={Boolean(errors.serialFrom) || undefined}
                        placeholder={schema?.example ?? '250000001'}
                      />
                      {errors.serialFrom ? (
                        <FieldError>{errors.serialFrom.message}</FieldError>
                      ) : null}
                    </Field>

                    <Field
                      data-invalid={Boolean(errors.serialTo) || undefined}
                      data-disabled={readOnly || undefined}
                    >
                      <FieldLabel htmlFor="batch-serial-to">{tr('Đến seri')} *</FieldLabel>
                      <Input
                        id="batch-serial-to"
                        {...form.register('serialTo', {
                          onChange: () => {
                            typedSerials.current.to = true;
                          },
                          onBlur: () => {
                            if (form.getValues('serialTo').trim() !== '') return;
                            typedSerials.current.to = false;
                            refreshSerials();
                          },
                        })}
                        disabled={readOnly}
                        aria-invalid={Boolean(errors.serialTo) || undefined}
                        placeholder={schema?.example ?? '250002000'}
                      />
                      {errors.serialTo ? <FieldError>{errors.serialTo.message}</FieldError> : null}
                    </Field>
                  </div>
                </div>
              ) : (
                <FieldDescription>
                  {tr('Mẫu theo số lượng không dùng dải seri.')}
                </FieldDescription>
              )}
            </FieldGroup>
          </SheetBody>

          <SheetFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {readOnly ? tr('Đóng') : tr('Hủy')}
            </Button>
            {!readOnly ? (
              <Button type="submit" disabled={submitting}>
                {submitting ? <Spinner data-icon="inline-start" /> : null}
                {editingBatch ? tr('Lưu lô in') : tr('Thêm lô in')}
              </Button>
            ) : null}
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
