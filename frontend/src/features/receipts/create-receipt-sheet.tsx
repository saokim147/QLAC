import { type ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Controller, useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertTriangle, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { DatePicker } from '@/components/shared/date-picker';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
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
import { Separator } from '@/components/ui/separator';
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Spinner } from '@/components/ui/spinner';
import { ApiClientError } from '@/api/client';
import { describeProgress } from '@/features/batches/batch-receiving';
import {
  suggestQuantityLine,
  suggestSerialLine,
  suggestSerialTo,
} from '@/features/receipts/receipt-suggestions';
import { TRACKING_MODE_LABELS } from '@/features/templates/template-labels';
import { useTranslate } from '@/i18n/translate';
import { useActionableCustodians, useActiveCustodianId, useActiveUsername } from '@/hooks/auth';
import { useRecordStockReceipt } from '@/hooks/custody';
import {
  getCustodianShortLabel,
  getSerialSchema,
  PACKAGING_UNITS,
} from '@/reference-data';
import {
  buildStockReceiptFormSchema,
  type StockReceiptLineValues,
  type StockReceiptFormValues,
} from '@/schema/stockReceiptFormSchema';
import type { PrintBatch, PublicationTemplate } from '@/types/catalog';
import type { RecordStockReceiptRequest } from '@/types/custody';
import { applyServerFieldErrors } from '@/utils/form-errors';
import { todayIsoDate } from '@/utils/date';
import { formatNumber } from '@/utils/format';
import {
  checkSerialDivisibility,
  describeSerialPattern,
  parseSerialRange,
} from '@/utils/serial-range';
import { Trans } from '@/i18n/trans';

interface CreateReceiptSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  templates: PublicationTemplate[];
  batches: PrintBatch[];
}

function createEmptyLineValues(activeTemplates: PublicationTemplate[]): StockReceiptLineValues {
  const first = activeTemplates[0];
  const isQty = first?.certificateDetail?.trackingMode === 'QUANTITY';
  return {
    printBatchId: '',
    templateId: first ? String(first.id) : '',
    quantity: '1',
    packagingUnitId: first
      ? String(isQty ? first.managementUnitId : first.distributionUnitId)
      : '1',
    unitPrice: '0',
    serialFrom: '',
    serialTo: '',
  };
}

export function CreateReceiptSheet({
  open,
  onOpenChange,
  templates,
  batches,
}: CreateReceiptSheetProps) {
  const tr = useTranslate();
  const activeCustodianId = useActiveCustodianId();
  const activeUser = useActiveUsername();
  const recordStockReceipt = useRecordStockReceipt();
  const activeTemplates = useMemo(
    () => templates.filter((t) => t.status === 'ACTIVE'),
    [templates],
  );

  const templateById = useMemo(
    () => new Map(templates.map((t) => [String(t.id), t])),
    [templates],
  );
  const batchById = useMemo(() => new Map(batches.map((b) => [String(b.id), b])), [batches]);

  const resolverSchema = useMemo(
    () => buildStockReceiptFormSchema(templateById),
    [templateById],
  );

  const form = useForm<StockReceiptFormValues>({
    resolver: zodResolver(resolverSchema),
    defaultValues: {
      receivingCustodianId: String(activeCustodianId),
      receivedOn: todayIsoDate(),
      recordedBy: activeUser,
      attachmentRef: '',
      lines: [],
    },
  });
  const errors = form.formState.errors;
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'lines' });
  const lines = form.watch('lines');
  const receivingCustodianId = form.watch('receivingCustodianId');

  const typedSerialToLines = useRef(new Set<string>());

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);

  useEffect(() => {
    if (open) {
      form.reset({
        receivingCustodianId: String(activeCustodianId),
        receivedOn: todayIsoDate(),
        recordedBy: activeUser,
        attachmentRef: '',
        lines: [createEmptyLineValues(activeTemplates)],
      });
      setSubmitError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activeCustodianId, activeUser]);

  const custodianItems = useActionableCustodians('stock.receive').map((c) => ({ value: String(c.id), label: c.shortLabel }));
  const unitItems = PACKAGING_UNITS.map((u) => ({ value: String(u.id), label: tr(u.name) }));
  const templateItems = [
    { value: '', label: tr('Chọn mẫu') },
    ...activeTemplates.map((t) => ({
      value: String(t.id),
      label: `${t.code} v${t.version} — ${t.name}`,
    })),
  ];
  const batchItems = [
    { value: '', label: tr('Chọn lô in') },
    ...batches
      .filter((b) => {
        const tpl = b.templateId != null ? templateById.get(String(b.templateId)) : undefined;
        return tpl?.status === 'ACTIVE' && b.receiving?.status !== 'FULLY_RECEIVED';
      })
      .map((b) => {
        const tpl = b.templateId != null ? templateById.get(String(b.templateId)) : undefined;
        const range = b.serialFrom && b.serialTo ? ` [${b.serialFrom}..${b.serialTo}]` : '';
        return {
          value: String(b.id),
          label: tr('Lô #{id} · {code} ({quantity}){range}', {
            id: b.id,
            code: tpl?.code ?? 'N/A',
            quantity:
              b.receiving?.status === 'PARTIALLY_RECEIVED'
                ? tr('còn {progress}', {
                    progress: describeProgress(b, b.receiving.total - b.receiving.received),
                  })
                : formatNumber(b.quantity),
            range,
          }),
        };
      }),
  ];

  const updateLine = (index: number, patch: Partial<StockReceiptLineValues>) => {
    form.setValue(`lines.${index}`, { ...form.getValues(`lines.${index}`), ...patch });
  };

  const handleSelectBatch = (index: number, batchIdStr: string) => {
    const batch = batchById.get(batchIdStr);
    if (!batch) {
      updateLine(index, { printBatchId: '' });
      return;
    }
    const tpl = batch.templateId != null ? templateById.get(String(batch.templateId)) : undefined;
    const isQty = tpl?.certificateDetail?.trackingMode === 'QUANTITY';
    const otherLines = form.getValues('lines').filter((_, i) => i !== index);
    typedSerialToLines.current.delete(fields[index].id);
    updateLine(index, {
      printBatchId: batchIdStr,
      templateId: batch.templateId != null ? String(batch.templateId) : '',
      packagingUnitId: isQty && tpl ? String(tpl.managementUnitId) : String(batch.quantityUnitId),
      unitPrice: String(batch.unitCost),
      ...(isQty
        ? suggestQuantityLine(batch)
        : suggestSerialLine(
            batch,
            otherLines.filter((l) => l.printBatchId === batchIdStr).map((l) => l.serialFrom),
          )),
    });
    form.clearErrors(`lines.${index}`);
  };

  const refreshSerialTo = (index: number) => {
    const line = form.getValues(`lines.${index}`);
    const batch = batchById.get(line.printBatchId);
    const detail = templateById.get(line.templateId)?.certificateDetail;
    const schema = getSerialSchema(detail?.serialSchemaId);
    if (!batch || !schema || detail?.trackingMode !== 'SERIALIZED') return;
    if (typedSerialToLines.current.has(fields[index].id)) return;
    form.setValue(`lines.${index}.serialTo`, suggestSerialTo(batch, schema, line.serialFrom, line.quantity));
  };

  const rememberTypedSerialTo = (index: number, serialTo: string) => {
    if (serialTo.trim() === '') typedSerialToLines.current.delete(fields[index].id);
    else typedSerialToLines.current.add(fields[index].id);
  };

  const handleSelectTemplate = (index: number, templateIdStr: string) => {
    const tpl = templateById.get(templateIdStr);
    const isQty = tpl?.certificateDetail?.trackingMode === 'QUANTITY';
    const batch = batchById.get(form.getValues(`lines.${index}.printBatchId`));
    updateLine(index, {
      templateId: templateIdStr,
      printBatchId: batch && String(batch.templateId) === templateIdStr ? String(batch.id) : '',
      packagingUnitId: tpl
        ? String(isQty ? tpl.managementUnitId : tpl.distributionUnitId)
        : form.getValues(`lines.${index}.packagingUnitId`),
      serialFrom: isQty ? '' : form.getValues(`lines.${index}.serialFrom`),
      serialTo: isQty ? '' : form.getValues(`lines.${index}.serialTo`),
    });
  };

  const handleValidSubmit = async (values: StockReceiptFormValues) => {
    setSubmitting(true);
    setSubmitError(null);

    const payload: RecordStockReceiptRequest = {
      receivingCustodianId: Number(values.receivingCustodianId),
      receivedOn: values.receivedOn,
      recordedBy: values.recordedBy,
      attachmentRef: values.attachmentRef || null,
      lines: values.lines.map((line) => {
        const tpl = templateById.get(line.templateId);
        const isQty = tpl?.certificateDetail?.trackingMode === 'QUANTITY';
        return {
          templateId: line.templateId !== '' ? Number(line.templateId) : 0,
          quantity: Number(line.quantity),
          packagingUnitId: Number(line.packagingUnitId),
          unitPrice: Number(line.unitPrice),
          printBatchId: line.printBatchId !== '' ? Number(line.printBatchId) : null,
          serialFrom: isQty ? null : line.serialFrom,
          serialTo: isQty ? null : line.serialTo,
        };
      }),
    };

    try {
      const code = await recordStockReceipt.mutateAsync(payload);
      toast.success(tr('Đã lưu phiếu nhập {code}.', { code }));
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
      <SheetContent className="data-[side=right]:sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>{tr('Nhập kho mới')}</SheetTitle>
          <SheetDescription>
            {tr('Phiếu đã lưu không sửa được.')}
          </SheetDescription>
        </SheetHeader>

        <form onSubmit={form.handleSubmit(handleValidSubmit)} noValidate className="flex min-h-0 flex-1 flex-col">
          <SheetBody>
            <ApiErrorBanner error={submitError} />

            <FieldGroup>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field data-invalid={Boolean(errors.receivingCustodianId) || undefined}>
                  <FieldLabel>{tr('Đơn vị nhận')} *</FieldLabel>
                  <Controller
                    control={form.control}
                    name="receivingCustodianId"
                    render={({ field }) => (
                      <Select
                        items={custodianItems}
                        value={field.value}
                        onValueChange={(v) => v && field.onChange(v)}
                      >
                        <SelectTrigger aria-label={tr('Đơn vị nhận')} className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent alignItemWithTrigger={false}>
                          <SelectGroup>
                            {custodianItems.map((i) => (
                              <SelectItem key={i.value} value={i.value}>
                                {i.label}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    )}
                  />
                  {errors.receivingCustodianId ? (
                    <FieldError>{errors.receivingCustodianId.message}</FieldError>
                  ) : null}
                </Field>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Field data-invalid={Boolean(errors.receivedOn) || undefined}>
                  <FieldLabel htmlFor="receipt-date">{tr('Ngày nhận')} *</FieldLabel>
                  <Controller
                    control={form.control}
                    name="receivedOn"
                    render={({ field }) => (
                      <DatePicker
                        id="receipt-date"
                        value={field.value}
                        onValueChange={field.onChange}
                        aria-invalid={Boolean(errors.receivedOn) || undefined}
                      />
                    )}
                  />
                  {errors.receivedOn ? <FieldError>{errors.receivedOn.message}</FieldError> : null}
                </Field>

                <Field data-invalid={Boolean(errors.recordedBy) || undefined}>
                  <FieldLabel htmlFor="receipt-recorded-by">{tr('Người ghi nhận')} *</FieldLabel>
                  <Input
                    id="receipt-recorded-by"
                    {...form.register('recordedBy')}
                    aria-invalid={Boolean(errors.recordedBy) || undefined}
                  />
                  {errors.recordedBy ? <FieldError>{errors.recordedBy.message}</FieldError> : null}
                </Field>

                <Field>
                  <FieldLabel htmlFor="receipt-attachment">{tr('Số chứng từ')}</FieldLabel>
                  <Input
                    id="receipt-attachment"
                    {...form.register('attachmentRef')}
                    placeholder={tr('VD: BBGN-01/2025')}
                  />
                </Field>
              </div>
            </FieldGroup>

            <Separator />

            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">{tr('Ấn chỉ nhập kho')} ({fields.length})</h2>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => append(createEmptyLineValues(activeTemplates))}
              >
                <Plus data-icon="inline-start" />
                {tr('Thêm dòng')}
              </Button>
            </div>

            <div className="flex flex-col gap-4">
              {fields.map((field, index) => {
                const line = lines[index];
                const tpl = templateById.get(line?.templateId ?? '');
                const isQty = tpl?.certificateDetail?.trackingMode === 'QUANTITY';
                const isSerialized = tpl?.certificateDetail?.trackingMode === 'SERIALIZED';
                const schema = getSerialSchema(tpl?.certificateDetail?.serialSchemaId);
                const branchMismatch =
                  tpl?.ownershipScope === 'BRANCH_LOCKED' &&
                  tpl.ownerUnitId != null &&
                  String(tpl.ownerUnitId) !== receivingCustodianId;

                const parsedRange =
                  isSerialized && schema && (line?.serialFrom || line?.serialTo)
                    ? parseSerialRange(line.serialFrom, line.serialTo, schema)
                    : null;
                const divCheck =
                  parsedRange?.ok && line?.quantity
                    ? checkSerialDivisibility(parsedRange.value.serialCount, Number(line.quantity))
                    : null;

                const lineErrors = errors.lines?.[index];
                const remainingSerials =
                  batchById.get(line?.printBatchId ?? '')?.receiving?.remainingSerials ?? [];

                return (
                  <div
                    key={field.id}
                    data-testid={`receipt-line-${index}`}
                    className="flex flex-col gap-3 rounded-2xl border bg-card p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold">{tr('Dòng')} #{index + 1}</span>
                        {tpl?.certificateDetail ? (
                          <Badge variant="outline" className="text-xs">
                            {tr(TRACKING_MODE_LABELS[tpl.certificateDetail.trackingMode])}
                          </Badge>
                        ) : null}
                      </div>
                      {fields.length > 1 ? (
                        <Button type="button" variant="ghost" size="xs" onClick={() => remove(index)}>
                          <Trash2 data-icon="inline-start" />
                          {tr('Xóa dòng')}
                        </Button>
                      ) : null}
                    </div>

                    {branchMismatch && tpl ? (
                      <Alert variant="destructive" data-testid={`branch-lock-warning-${index}`}>
                        <AlertTriangle />
                        <AlertTitle>{tr('Sai đơn vị nhận')}</AlertTitle>
                        <AlertDescription>
                          <Trans
                            message="Chỉ {custodian} được nhập mẫu {code}."
                            values={{
                              code: tpl.code,
                              custodian: <strong>{getCustodianShortLabel(tpl.ownerUnitId)}</strong>,
                            }}
                          />
                        </AlertDescription>
                      </Alert>
                    ) : null}

                    <FieldGroup>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <Field data-invalid={Boolean(lineErrors?.printBatchId) || undefined}>
                          <FieldLabel>{tr('Lô in')} *</FieldLabel>
                          <Controller
                            control={form.control}
                            name={`lines.${index}.printBatchId`}
                            render={({ field: lineField }) => (
                              <Select
                                items={batchItems}
                                value={lineField.value}
                                onValueChange={(v) => handleSelectBatch(index, v ?? '')}
                              >
                                <SelectTrigger
                                  aria-label={tr('Lô in dòng {line}', { line: index + 1 })}
                                  className="w-full"
                                >
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent alignItemWithTrigger={false}>
                                  <SelectGroup>
                                    {batchItems.map((i) => (
                                      <SelectItem key={i.value || 'empty'} value={i.value}>
                                        {i.label}
                                      </SelectItem>
                                    ))}
                                  </SelectGroup>
                                </SelectContent>
                              </Select>
                            )}
                          />
                          {lineErrors?.printBatchId ? (
                            <FieldError>{lineErrors.printBatchId.message}</FieldError>
                          ) : batchItems.length === 1 ? (
                            <FieldDescription>{tr('Không còn lô in nào chờ nhập kho.')}</FieldDescription>
                          ) : null}
                        </Field>

                        <Field data-invalid={Boolean(lineErrors?.templateId) || undefined}>
                          <FieldLabel>{tr('Mẫu ấn chỉ')} *</FieldLabel>
                          <Controller
                            control={form.control}
                            name={`lines.${index}.templateId`}
                            render={({ field: lineField }) => (
                              <Select
                                items={templateItems}
                                value={lineField.value}
                                onValueChange={(v) => handleSelectTemplate(index, v ?? '')}
                              >
                                <SelectTrigger
                                  aria-label={tr('Mẫu ấn chỉ dòng {line}', { line: index + 1 })}
                                  className="w-full"
                                >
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
                          {lineErrors?.templateId ? (
                            <FieldError>{lineErrors.templateId.message}</FieldError>
                          ) : null}
                        </Field>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <Field data-invalid={Boolean(lineErrors?.quantity) || undefined}>
                          <FieldLabel htmlFor={`receipt-qty-${field.id}`}>{tr('Số lượng')} *</FieldLabel>
                          <Input
                            id={`receipt-qty-${field.id}`}
                            aria-label={tr('Số lượng dòng {line}', { line: index + 1 })}
                            type="number"
                            min={1}
                            {...form.register(`lines.${index}.quantity`, { onChange: () => refreshSerialTo(index) })}
                            aria-invalid={Boolean(lineErrors?.quantity) || undefined}
                          />
                          {lineErrors?.quantity ? (
                            <FieldError>{lineErrors.quantity.message}</FieldError>
                          ) : null}
                        </Field>

                        <Field
                          data-disabled={isQty || undefined}
                          data-invalid={Boolean(lineErrors?.packagingUnitId) || undefined}
                        >
                          <FieldLabel>{tr('Đơn vị đóng gói')} *</FieldLabel>
                          <Controller
                            control={form.control}
                            name={`lines.${index}.packagingUnitId`}
                            render={({ field: lineField }) => (
                              <Select
                                items={unitItems}
                                value={lineField.value}
                                onValueChange={(v) => v && lineField.onChange(v)}
                                disabled={isQty}
                              >
                                <SelectTrigger
                                  aria-label={tr('Đơn vị đóng gói dòng {line}', { line: index + 1 })}
                                  data-testid={`receipt-unit-${index}`}
                                  className="w-full"
                                >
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
                          {isQty ? (
                            <FieldDescription>{tr('Theo đơn vị quản lý của mẫu.')}</FieldDescription>
                          ) : null}
                          {lineErrors?.packagingUnitId ? (
                            <FieldError>{lineErrors.packagingUnitId.message}</FieldError>
                          ) : null}
                        </Field>

                        <Field data-invalid={Boolean(lineErrors?.unitPrice) || undefined}>
                          <FieldLabel htmlFor={`receipt-price-${field.id}`}>{tr('Đơn giá')} *</FieldLabel>
                          <Input
                            id={`receipt-price-${field.id}`}
                            aria-label={tr('Đơn giá dòng {line}', { line: index + 1 })}
                            type="number"
                            min={0}
                            step="any"
                            {...form.register(`lines.${index}.unitPrice`)}
                            aria-invalid={Boolean(lineErrors?.unitPrice) || undefined}
                          />
                          {lineErrors?.unitPrice ? (
                            <FieldError>{lineErrors.unitPrice.message}</FieldError>
                          ) : null}
                        </Field>
                      </div>

                      {isSerialized ? (
                        <div className="flex flex-col gap-2 rounded-xl bg-muted/60 p-3">
                          {schema ? (
                            <p className="text-xs text-muted-foreground">
                              {tr('Quy cách seri')}:{' '}
                              <span className="font-mono font-medium">
                                {describeSerialPattern(schema)}
                              </span>
                            </p>
                          ) : null}
                          {remainingSerials.length > 0 ? (
                            <p className="text-xs text-muted-foreground">
                              {tr('Chưa nhập')}:{' '}
                              <span className="font-mono font-medium">
                                {remainingSerials
                                  .map((span) => `${span.serialFrom} → ${span.serialTo}`)
                                  .join(', ')}
                              </span>
                            </p>
                          ) : null}
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <Field data-invalid={Boolean(lineErrors?.serialFrom) || undefined}>
                              <FieldLabel htmlFor={`receipt-sfrom-${field.id}`}>{tr('Từ seri')} *</FieldLabel>
                              <Input
                                id={`receipt-sfrom-${field.id}`}
                                aria-label={tr('Từ seri dòng {line}', { line: index + 1 })}
                                {...form.register(`lines.${index}.serialFrom`, { onChange: () => refreshSerialTo(index) })}
                                aria-invalid={Boolean(lineErrors?.serialFrom) || undefined}
                                placeholder={schema?.example ?? '250000001'}
                              />
                              {lineErrors?.serialFrom ? (
                                <FieldError>{lineErrors.serialFrom.message}</FieldError>
                              ) : null}
                            </Field>

                            <Field data-invalid={Boolean(lineErrors?.serialTo) || undefined}>
                              <FieldLabel htmlFor={`receipt-sto-${field.id}`}>{tr('Đến seri')} *</FieldLabel>
                              <Input
                                id={`receipt-sto-${field.id}`}
                                aria-label={tr('Đến seri dòng {line}', { line: index + 1 })}
                                {...form.register(`lines.${index}.serialTo`, {
                                  onChange: (event: ChangeEvent<HTMLInputElement>) =>
                                    rememberTypedSerialTo(index, event.target.value),
                                })}
                                aria-invalid={Boolean(lineErrors?.serialTo) || undefined}
                                placeholder={schema?.example ?? '250002000'}
                              />
                              {lineErrors?.serialTo ? (
                                <FieldError>{lineErrors.serialTo.message}</FieldError>
                              ) : null}
                            </Field>
                          </div>

                          {parsedRange && !parsedRange.ok ? (
                            <p className="text-xs text-destructive">{parsedRange.error}</p>
                          ) : null}
                          {divCheck ? (
                            <p
                              className={
                                divCheck.valid
                                  ? 'text-xs text-muted-foreground'
                                  : 'text-xs text-destructive'
                              }
                            >
                              {divCheck.valid
                                ? tr('Số seri: {count} tờ ({sheetsPerUnit} tờ / đơn vị).', {
                                  count: formatNumber(divCheck.serialCount),
                                  sheetsPerUnit: formatNumber(divCheck.sheetsPerUnit),
                                })
                                : divCheck.reason}
                            </p>
                          ) : null}
                        </div>
                      ) : null}
                    </FieldGroup>
                  </div>
                );
              })}
            </div>
          </SheetBody>

          <SheetFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {tr('Hủy')}
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? <Spinner data-icon="inline-start" /> : null}
              {tr('Nhập kho')}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
