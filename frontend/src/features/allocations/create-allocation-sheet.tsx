import { useEffect, useMemo, useState } from 'react';
import { Controller, useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, Split, Trash2 } from 'lucide-react';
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
import { useTranslate } from '@/i18n/translate';
import {
  useActionableCustodians,
  useActiveCustodianId,
  useActiveUsername,
  useViewableCustodians,
} from '@/hooks/auth';
import { AgentCodeHint } from '@/features/agents/agent-code-hint';
import { suggestReturnRange, sumAvailableStock } from '@/features/recalls/recall-helpers';
import { TRACKING_MODE_LABELS } from '@/features/templates/template-labels';
import { useAdjustAllocation, useCreateAllocation, useCustodianStock } from '@/hooks/custody';
import { ApiClientError } from '@/api/client';
import type { AllocateDraftPrefill } from '@/stores/workspace-store';
import {
  getCustodianShortLabel,
  getPackagingUnitName,
  getSerialSchema,
  getSubordinates,
  PACKAGING_UNITS,
} from '@/reference-data';
import {
  buildAllocationFormSchema,
  type AllocationLineValues,
  type AllocationFormValues,
} from '@/schema/allocationFormSchema';
import { sumLines } from '@/schema/voucher-lines';
import type { PublicationTemplate } from '@/types/catalog';
import type { Allocation, AllocationRequest, CreateAllocationRequest, SerialHolding } from '@/types/custody';
import { applyServerFieldErrors } from '@/utils/form-errors';
import { todayIsoDate } from '@/utils/date';
import { formatNumber } from '@/utils/format';
import {
  checkSerialDivisibility,
  describeSerialPattern,
  parseSerialRange,
  splitMultiSerialRanges,
} from '@/utils/serial-range';

interface CreateAllocationSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  templates: PublicationTemplate[];
  prefill: AllocateDraftPrefill | null;
  adjusting: Allocation | null;
  answering?: AllocationRequest | null;
}

function toLineValues(line: Allocation['lines'][number]): AllocationLineValues {
  return {
    templateId: String(line.templateId),
    quantity: String(line.quantity),
    packagingUnitId: String(line.packagingUnitId),
    serialFrom: line.serialFrom ?? '',
    serialTo: line.serialTo ?? '',
    multiRangeText: '',
  };
}

function createEmptyLineValues(
  activeTemplates: PublicationTemplate[],
  prefill?: AllocateDraftPrefill | null,
): AllocationLineValues {
  const tpl =
    (prefill ? activeTemplates.find((t) => t.id === prefill.templateId) : undefined) ??
    activeTemplates[0];
  const isQty = tpl?.certificateDetail?.trackingMode === 'QUANTITY';
  return {
    templateId: tpl ? String(tpl.id) : '',
    quantity: '1',
    packagingUnitId: tpl
      ? String(isQty ? tpl.managementUnitId : tpl.distributionUnitId)
      : '1',
    serialFrom: isQty ? '' : (prefill?.serialFrom ?? ''),
    serialTo: isQty ? '' : (prefill?.serialTo ?? ''),
    multiRangeText: '',
  };
}

function toRequestedLineValues(
  request: AllocationRequest,
  activeTemplates: PublicationTemplate[],
): AllocationLineValues[] {
  return request.lines.flatMap((line) => {
    const template = activeTemplates.find((t) => t.id === line.templateId);
    return template
      ? [
          {
            templateId: String(line.templateId),
            quantity: String(line.quantity),
            packagingUnitId: String(template.managementUnitId),
            serialFrom: '',
            serialTo: '',
            multiRangeText: '',
          },
        ]
      : [];
  });
}

function pickDefaultRecipient(fromId: number): string {
  const [first] = getSubordinates(fromId);
  return first ? String(first.id) : '';
}

export function CreateAllocationSheet({
  open,
  onOpenChange,
  templates,
  prefill,
  adjusting,
  answering = null,
}: CreateAllocationSheetProps) {
  const tr = useTranslate();
  const activeCustodianId = useActiveCustodianId();
  const activeUser = useActiveUsername();
  const createMutation = useCreateAllocation();
  const adjustMutation = useAdjustAllocation();
  const activeTemplates = useMemo(
    () =>
      templates.filter(
        (t) =>
          (t.status === 'ACTIVE' && (!answering || answering.lines.some((l) => l.templateId === t.id))) ||
          adjusting?.lines.some((l) => l.templateId === t.id),
      ),
    [templates, adjusting, answering],
  );

  const templateById = useMemo(
    () => new Map(templates.map((t) => [String(t.id), t])),
    [templates],
  );

  const resolverSchema = useMemo(
    () => buildAllocationFormSchema(templateById, {
        needsReason: adjusting !== null,
        requested: answering?.lines,
      }),
    [templateById, adjusting, answering],
  );

  const form = useForm<AllocationFormValues>({
    resolver: zodResolver(resolverSchema),
    defaultValues: {
      code: '',
      fromCustodianId: String(activeCustodianId),
      toCustodianId: pickDefaultRecipient(activeCustodianId),
      allocatedOn: todayIsoDate(),
      recordedBy: activeUser,
      receivingAgentCode: '',
      reason: '',
      lines: [],
    },
  });
  const errors = form.formState.errors;
  const { fields, append, remove, replace } = useFieldArray({
    control: form.control,
    name: 'lines',
  });
  const lines = form.watch('lines');
  const fromCustodianId = form.watch('fromCustodianId');

  const senderStockQuery = useCustodianStock(
    open && fromCustodianId !== '' ? Number(fromCustodianId) : null,
  );
  const senderStock = senderStockQuery.data ?? null;
  const loadingStock = senderStockQuery.isPending;
  const viewableCustodians = useViewableCustodians();
  const showsRequesterStock = viewableCustodians.some((c) => c.id === answering?.requestingCustodianId);
  const requesterStockQuery = useCustodianStock(answering?.requestingCustodianId, open && showsRequesterStock);
  const requesterStock = useMemo(() => sumAvailableStock(requesterStockQuery.data), [requesterStockQuery.data]);
  const allocated = sumLines(lines, templateById);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [multiRangeErrors, setMultiRangeErrors] = useState<Record<number, string | null>>({});

  useEffect(() => {
    if (open && adjusting) {
      form.reset({
        code: adjusting.code,
        fromCustodianId: String(adjusting.fromCustodianId),
        toCustodianId: String(adjusting.toCustodianId),
        allocatedOn: adjusting.allocatedOn,
        recordedBy: adjusting.recordedBy,
        receivingAgentCode: adjusting.receivingAgentCode ?? '',
        reason: '',
        lines: adjusting.lines.map(toLineValues),
      });
      setSubmitError(null);
      setMultiRangeErrors({});
    } else if (open) {
      const initialFrom = answering?.superiorCustodianId ?? prefill?.fromCustodianId ?? activeCustodianId;
      form.reset({
        code: '',
        fromCustodianId: String(initialFrom),
        toCustodianId: answering ? String(answering.requestingCustodianId) : pickDefaultRecipient(initialFrom),
        allocatedOn: todayIsoDate(),
        recordedBy: activeUser,
        receivingAgentCode: answering?.receivingAgentCode ?? '',
        reason: '',
        lines: answering
          ? toRequestedLineValues(answering, activeTemplates)
          : [createEmptyLineValues(activeTemplates, prefill)],
      });
      setSubmitError(null);
      setMultiRangeErrors({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, prefill, adjusting, answering, activeCustodianId, activeUser]);

  useEffect(() => {
    if (!open || activeTemplates.length === 0) return;
    const first = form.getValues('lines.0');
    if (fields.length === 1 && first?.templateId === '') {
      replace([createEmptyLineValues(activeTemplates, prefill)]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activeTemplates, prefill]);

  const senderItems = useActionableCustodians('stock.allocate').filter((c) => getSubordinates(c.id).length > 0).map((c) => ({
    value: String(c.id),
    label: c.shortLabel,
  }));
  const recipientItems = getSubordinates(Number(fromCustodianId)).map((c) => ({
    value: String(c.id),
    label: c.shortLabel,
  }));
  const unitItems = PACKAGING_UNITS.map((u) => ({ value: String(u.id), label: tr(u.name) }));
  const templateItems = [
    { value: '', label: tr('Chọn mẫu') },
    ...activeTemplates.map((t) => ({
      value: String(t.id),
      label: `${t.code} v${t.version} — ${t.name}`,
    })),
  ];

  const updateLine = (index: number, patch: Partial<AllocationLineValues>) => {
    form.setValue(`lines.${index}`, { ...form.getValues(`lines.${index}`), ...patch });
  };

  const handleSelectTemplate = (index: number, templateIdStr: string) => {
    const tpl = templateById.get(templateIdStr);
    const isQty = tpl?.certificateDetail?.trackingMode === 'QUANTITY';
    updateLine(index, {
      templateId: templateIdStr,
      packagingUnitId: tpl
        ? String(isQty ? tpl.managementUnitId : tpl.distributionUnitId)
        : form.getValues(`lines.${index}.packagingUnitId`),
      serialFrom: isQty ? '' : form.getValues(`lines.${index}.serialFrom`),
      serialTo: isQty ? '' : form.getValues(`lines.${index}.serialTo`),
    });
    setMultiRangeErrors((prev) => ({ ...prev, [index]: null }));
  };

  const handleSplitMultiRange = (index: number) => {
    const line = form.getValues(`lines.${index}`);
    const tpl = templateById.get(line.templateId);
    const schema = getSerialSchema(tpl?.certificateDetail?.serialSchemaId);
    if (!line || !schema) return;

    const result = splitMultiSerialRanges(line.multiRangeText, schema);
    if (!result.ok) {
      setMultiRangeErrors((prev) => ({ ...prev, [index]: result.error }));
      return;
    }

    const expanded: AllocationLineValues[] = result.ranges.map((r) => ({
      templateId: line.templateId,
      quantity: String(r.serialCount),
      packagingUnitId: tpl ? String(tpl.managementUnitId) : line.packagingUnitId,
      serialFrom: r.serialFrom,
      serialTo: r.serialTo,
      multiRangeText: '',
    }));

    const nextLines = form.getValues('lines').flatMap((item, i) =>
      i === index ? expanded : [item],
    );
    replace(nextLines);
    setMultiRangeErrors({});
  };

  const handlePickHolding = (index: number, holding: SerialHolding) => {
    const { templateId } = form.getValues(`lines.${index}`);
    const template = templateById.get(templateId);
    const schema = getSerialSchema(template?.certificateDetail?.serialSchemaId);
    const requested = answering?.lines.find((l) => String(l.templateId) === templateId);
    if (!requested || !template || !schema) {
      updateLine(index, { serialFrom: holding.serialFrom, serialTo: holding.serialTo });
      return;
    }
    const others = form.getValues('lines').filter((_, i) => i !== index);
    const remaining = requested.quantity - (sumLines(others, templateById).get(templateId) ?? 0);
    const range = suggestReturnRange(holding, remaining, schema);
    const parsed = parseSerialRange(range.serialFrom, range.serialTo, schema);
    updateLine(index, {
      ...range,
      quantity: parsed.ok ? String(parsed.value.serialCount) : String(remaining),
      packagingUnitId: String(template.managementUnitId),
    });
  };

  const handleValidSubmit = async (values: AllocationFormValues) => {
    setSubmitting(true);
    setSubmitError(null);

    const payload: CreateAllocationRequest = {
      code: values.code,
      fromCustodianId: Number(values.fromCustodianId),
      toCustodianId: Number(values.toCustodianId),
      allocatedOn: values.allocatedOn,
      recordedBy: values.recordedBy,
      receivingAgentCode: values.receivingAgentCode || null,
      allocationRequestId: answering?.id ?? null,
      lines: values.lines.map((line) => {
        const tpl = templateById.get(line.templateId);
        const isQty = tpl?.certificateDetail?.trackingMode === 'QUANTITY';
        return {
          templateId: line.templateId !== '' ? Number(line.templateId) : 0,
          quantity: Number(line.quantity),
          packagingUnitId: Number(line.packagingUnitId),
          serialFrom: isQty ? null : line.serialFrom,
          serialTo: isQty ? null : line.serialTo,
        };
      }),
    };

    try {
      if (adjusting) {
        await adjustMutation.mutateAsync({
          id: adjusting.id,
          payload: {
            actingCustodianId: adjusting.fromCustodianId,
            toCustodianId: payload.toCustodianId,
            reason: values.reason,
            lines: payload.lines,
            receivingAgentCode: payload.receivingAgentCode,
          },
        });
        toast.success(tr('Đã điều chỉnh phiếu {code}, chờ xác nhận.', { code: payload.code }));
      } else {
        await createMutation.mutateAsync(payload);
        toast.success(tr('Đã lập phiếu {code}, chờ xác nhận.', { code: payload.code }));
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
      <SheetContent className="data-[side=right]:sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>
            {adjusting
              ? tr('Điều chỉnh phiếu {code}', { code: adjusting.code })
              : answering
                ? tr('Cấp phát theo đề nghị {code}', { code: answering.code })
                : tr('Lập phiếu cấp phát')}
          </SheetTitle>
          <SheetDescription>
            {adjusting
              ? tr('Nội dung cũ vẫn được lưu trong phiếu.')
              : tr('Ấn chỉ được giữ lại đến khi đơn vị nhận xác nhận.')}
          </SheetDescription>
        </SheetHeader>

        <form onSubmit={form.handleSubmit(handleValidSubmit)} noValidate className="flex min-h-0 flex-1 flex-col">
          <SheetBody>
            <ApiErrorBanner error={submitError} />

            {answering ? (
              <div data-testid="answered-request" className="flex flex-col gap-1 rounded-2xl bg-muted/60 p-3 text-xs">
                <p>
                  {tr('{requestingCustodian} đề nghị ngày {requestedOn}', {
                    requestingCustodian: getCustodianShortLabel(answering.requestingCustodianId),
                    requestedOn: answering.requestedOn,
                  })}
                  {answering.note ? `: ${answering.note}` : ''}
                </p>
                <ul className="flex flex-col gap-1">
                  {answering.lines.map((line) => {
                    const template = templateById.get(String(line.templateId));
                    return (
                      <li key={line.id}>
                        <strong>{template?.code ?? `#${line.templateId}`}</strong>: {tr('đề nghị {quantity}, phiếu này cấp {allocated}', {
                          quantity: formatNumber(line.quantity),
                          allocated: formatNumber(allocated.get(String(line.templateId)) ?? 0),
                        })}
                        {showsRequesterStock
                          ? tr(', đơn vị đề nghị còn tồn {available}', {
                            available: requesterStockQuery.data ? formatNumber(requesterStock.get(line.templateId) ?? 0) : '…',
                          })
                          : ''}
                        {template?.status === 'ACTIVE' ? '' : tr(' - mẫu đã ngưng, không cấp được')}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}

            <FieldGroup>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Field data-invalid={Boolean(errors.code) || undefined}>
                  <FieldLabel htmlFor="alloc-code">{tr('Mã phiếu cấp phát')} *</FieldLabel>
                  <Input
                    id="alloc-code"
                    {...form.register('code')}
                    readOnly={adjusting !== null}
                    aria-invalid={Boolean(errors.code) || undefined}
                    placeholder={tr('VD: CP250001')}
                  />
                  {errors.code ? <FieldError>{errors.code.message}</FieldError> : null}
                </Field>

                <Field data-invalid={Boolean(errors.fromCustodianId) || undefined}>
                  <FieldLabel>{tr('Đơn vị cấp')} *</FieldLabel>
                  <Controller
                    control={form.control}
                    name="fromCustodianId"
                    render={({ field }) => (
                      <Select
                        items={senderItems}
                        value={field.value}
                        disabled={adjusting !== null || answering !== null}
                        onValueChange={(v) => {
                          if (!v) return;
                          field.onChange(v);
                          form.setValue('toCustodianId', pickDefaultRecipient(Number(v)));
                          form.clearErrors('toCustodianId');
                        }}
                      >
                        <SelectTrigger aria-label={tr('Đơn vị cấp')} className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent alignItemWithTrigger={false}>
                          <SelectGroup>
                            {senderItems.map((i) => (
                              <SelectItem key={i.value} value={i.value}>
                                {i.label}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    )}
                  />
                  {errors.fromCustodianId ? (
                    <FieldError>{errors.fromCustodianId.message}</FieldError>
                  ) : null}
                </Field>

                <Field data-invalid={Boolean(errors.toCustodianId) || undefined}>
                  <FieldLabel>{tr('Cấp cho đơn vị')} *</FieldLabel>
                  <Controller
                    control={form.control}
                    name="toCustodianId"
                    render={({ field }) => (
                      <Select
                        items={recipientItems}
                        value={field.value}
                        disabled={answering !== null || adjusting?.allocationRequestId != null}
                        onValueChange={(v) => v && field.onChange(v)}
                      >
                        <SelectTrigger aria-label={tr('Cấp cho đơn vị')} className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent alignItemWithTrigger={false}>
                          <SelectGroup>
                            {recipientItems.map((i) => (
                              <SelectItem key={i.value} value={i.value}>
                                {i.label}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    )}
                  />
                  {errors.toCustodianId ? (
                    <FieldError>{errors.toCustodianId.message}</FieldError>
                  ) : null}
                </Field>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Field data-invalid={Boolean(errors.allocatedOn) || undefined}>
                  <FieldLabel htmlFor="alloc-date">{tr('Ngày cấp phát')} *</FieldLabel>
                  <Controller
                    control={form.control}
                    name="allocatedOn"
                    render={({ field }) => (
                      <DatePicker
                        id="alloc-date"
                        value={field.value}
                        onValueChange={field.onChange}
                        disabled={adjusting !== null}
                        aria-invalid={Boolean(errors.allocatedOn) || undefined}
                      />
                    )}
                  />
                  {errors.allocatedOn ? (
                    <FieldError>{errors.allocatedOn.message}</FieldError>
                  ) : null}
                </Field>

                <Field data-invalid={Boolean(errors.recordedBy) || undefined}>
                  <FieldLabel htmlFor="alloc-recorded-by">{tr('Người lập phiếu')} *</FieldLabel>
                  <Input
                    id="alloc-recorded-by"
                    {...form.register('recordedBy')}
                    readOnly={adjusting !== null}
                    aria-invalid={Boolean(errors.recordedBy) || undefined}
                  />
                  {errors.recordedBy ? <FieldError>{errors.recordedBy.message}</FieldError> : null}
                </Field>

                <Field>
                  <FieldLabel htmlFor="alloc-agent-code">{tr('Mã đại lý nhận')}</FieldLabel>
                  <Input
                    id="alloc-agent-code"
                    {...form.register('receivingAgentCode')}
                    placeholder={tr('VD: DL-AG-01')}
                  />
                  <AgentCodeHint
                    code={form.watch('receivingAgentCode')}
                    onPick={(code) => form.setValue('receivingAgentCode', code)}
                  />
                </Field>
              </div>

              {adjusting ? (
                <Field data-invalid={Boolean(errors.reason) || undefined}>
                  <FieldLabel htmlFor="alloc-reason">{tr('Lý do điều chỉnh')} *</FieldLabel>
                  <Input
                    id="alloc-reason"
                    {...form.register('reason')}
                    aria-invalid={Boolean(errors.reason) || undefined}
                    placeholder={tr('VD: Đại lý chỉ nhận 5 quyển')}
                  />
                  {errors.reason ? <FieldError>{errors.reason.message}</FieldError> : null}
                </Field>
              ) : null}
            </FieldGroup>

            <Separator />

            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">{tr('Ấn chỉ cấp phát')} ({fields.length})</h2>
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
                const lineErrors = errors.lines?.[index];
                const multiRangeError = multiRangeErrors[index] ?? null;

                const availableHoldings =
                  senderStock?.serialHoldings.filter(
                    (h) =>
                      String(h.templateId) === line?.templateId &&
                      (h.status === 'AVAILABLE' ||
                        (adjusting !== null && h.lockedByAllocationId === adjusting.id)),
                  ) ?? [];
                const heldQuantity = (adjusting?.lines ?? [])
                  .filter((l) => String(l.templateId) === line?.templateId)
                  .reduce((sum, l) => sum + l.quantity, 0);
                const availableQuantity =
                  (senderStock?.quantityBalances.find((b) => String(b.templateId) === line?.templateId)
                    ?.availableQuantity ?? 0) + heldQuantity;

                const parsedRange =
                  isSerialized && schema && (line?.serialFrom || line?.serialTo)
                    ? parseSerialRange(line.serialFrom, line.serialTo, schema)
                    : null;
                const divCheck =
                  parsedRange?.ok && line?.quantity
                    ? checkSerialDivisibility(parsedRange.value.serialCount, Number(line.quantity))
                    : null;

                return (
                  <div
                    key={field.id}
                    data-testid={`alloc-line-${index}`}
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

                    <FieldGroup>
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

                      {tpl ? (
                        <div className="flex flex-col gap-1.5 rounded-xl bg-muted/60 p-3 text-xs">
                          <span className="font-medium text-muted-foreground">
                            {adjusting
                              ? tr('Có thể cấp, gồm cả phần phiếu này đang giữ:')
                              : tr('Có thể cấp:')}
                          </span>
                          {loadingStock ? (
                            <span className="text-muted-foreground">{tr('Đang tải tồn kho...')}</span>
                          ) : isSerialized ? (
                            availableHoldings.length === 0 ? (
                              <span className="text-muted-foreground">
                                {tr('Không còn dải seri khả dụng.')}
                              </span>
                            ) : (
                              <div className="flex flex-wrap gap-1.5">
                                {availableHoldings.map((h) => (
                                  <Button
                                    key={h.id}
                                    type="button"
                                    size="xs"
                                    variant="outline"
                                    onClick={() => handlePickHolding(index, h)}
                                  >
                                    {tr('{serialFrom} → {serialTo} ({count} tờ)', {
                                      serialFrom: h.serialFrom,
                                      serialTo: h.serialTo,
                                      count: formatNumber(h.seqTo - h.seqFrom + 1),
                                    })}
                                  </Button>
                                ))}
                              </div>
                            )
                          ) : (
                            <span>
                              {tr('Khả dụng')}:{' '}
                              <strong>
                                {formatNumber(availableQuantity)}{' '}
                                {getPackagingUnitName(tpl.managementUnitId)}
                              </strong>
                            </span>
                          )}
                        </div>
                      ) : null}

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <Field data-invalid={Boolean(lineErrors?.quantity) || undefined}>
                          <FieldLabel htmlFor={`alloc-qty-${field.id}`}>{tr('Số lượng')} *</FieldLabel>
                          <Input
                            id={`alloc-qty-${field.id}`}
                            aria-label={tr('Số lượng dòng {line}', { line: index + 1 })}
                            type="number"
                            min={1}
                            {...form.register(`lines.${index}.quantity`)}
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
                                  data-testid={`alloc-unit-${index}`}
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
                      </div>

                      {isSerialized ? (
                        <div className="flex flex-col gap-2.5 rounded-xl bg-muted/60 p-3">
                          {schema ? (
                            <p className="text-xs text-muted-foreground">
                              {tr('Quy cách seri')}:{' '}
                              <span className="font-mono font-medium">
                                {describeSerialPattern(schema)}
                              </span>
                            </p>
                          ) : null}

                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <Field data-invalid={Boolean(lineErrors?.serialFrom) || undefined}>
                              <FieldLabel htmlFor={`alloc-sfrom-${field.id}`}>{tr('Từ seri')} *</FieldLabel>
                              <Input
                                id={`alloc-sfrom-${field.id}`}
                                aria-label={tr('Từ seri dòng {line}', { line: index + 1 })}
                                {...form.register(`lines.${index}.serialFrom`)}
                                aria-invalid={Boolean(lineErrors?.serialFrom) || undefined}
                              />
                              {lineErrors?.serialFrom ? (
                                <FieldError>{lineErrors.serialFrom.message}</FieldError>
                              ) : null}
                            </Field>

                            <Field data-invalid={Boolean(lineErrors?.serialTo) || undefined}>
                              <FieldLabel htmlFor={`alloc-sto-${field.id}`}>{tr('Đến seri')} *</FieldLabel>
                              <Input
                                id={`alloc-sto-${field.id}`}
                                aria-label={tr('Đến seri dòng {line}', { line: index + 1 })}
                                {...form.register(`lines.${index}.serialTo`)}
                                aria-invalid={Boolean(lineErrors?.serialTo) || undefined}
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

                          <div className="flex flex-col gap-1.5 border-t pt-2">
                            <span className="text-xs text-muted-foreground">
                              {tr('Nhập nhiều dải cùng lúc')}
                            </span>
                            <div className="flex gap-2">
                              <Input
                                aria-label={tr('Dán nhiều dải seri dòng {line}', { line: index + 1 })}
                                placeholder={tr('A-B, C-D hoặc A..B, C..D')}
                                {...form.register(`lines.${index}.multiRangeText`)}
                              />
                              <Button
                                type="button"
                                variant="outline"
                                className="h-9"
                                onClick={() => handleSplitMultiRange(index)}
                              >
                                <Split data-icon="inline-start" />
                                {tr('Tách dải')}
                              </Button>
                            </div>
                            {multiRangeError ? (
                              <p className="text-xs text-destructive">{multiRangeError}</p>
                            ) : null}
                          </div>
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
              {adjusting ? tr('Lưu điều chỉnh') : tr('Lập phiếu cấp phát')}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
