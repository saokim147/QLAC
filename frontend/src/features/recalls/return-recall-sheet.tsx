import { useEffect, useMemo, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, Trash2 } from 'lucide-react';
import { Controller, useFieldArray, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { ApiClientError } from '@/api/client';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { DatePicker } from '@/components/shared/date-picker';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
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
import { useCustodianStock, useReturnRecall } from '@/hooks/custody';
import { getCustodianShortLabel, getPackagingUnitName, getSerialSchema } from '@/reference-data';
import {
  buildRecallReturnFormSchema,
  type RecallReturnFormValues,
} from '@/schema/recallFormSchema';
import { sumLines } from '@/schema/voucher-lines';
import type { PublicationTemplate } from '@/types/catalog';
import type { Recall } from '@/types/custody';
import { todayIsoDate } from '@/utils/date';
import { applyServerFieldErrors } from '@/utils/form-errors';
import { formatNumber } from '@/utils/format';
import { describeSerialPattern } from '@/utils/serial-range';
import { getLastReturn, suggestReturnRange } from './recall-helpers';

interface ReturnRecallSheetProps {
  recall: Recall;
  onClose: () => void;
  templates: PublicationTemplate[];
}

const emptyLine = (templateId: number) => ({
  templateId: String(templateId),
  quantity: '',
  serialFrom: '',
  serialTo: '',
});

export function ReturnRecallSheet({ recall, onClose, templates }: ReturnRecallSheetProps) {
  const tr = useTranslate();
  const returnMutation = useReturnRecall();
  const stockQuery = useCustodianStock(recall.subordinateCustodianId);
  const [submitError, setSubmitError] = useState<unknown>(null);

  const templateById = useMemo(() => new Map(templates.map((t) => [String(t.id), t])), [templates]);
  const schema = useMemo(() => buildRecallReturnFormSchema(recall.lines, templateById), [recall, templateById]);
  const form = useForm<RecallReturnFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      returnedOn: todayIsoDate(),
      scheduleRef: '',
      shortfallReason: '',
      lines: recall.lines.map((l) => emptyLine(l.templateId)),
    },
  });
  const errors = form.formState.errors;
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'lines' });
  const values = form.watch('lines');
  const totals = sumLines(values, templateById);
  const isShort = recall.lines.some((l) => (totals.get(String(l.templateId)) ?? 0) < l.quantity);
  const lastAttempt = getLastReturn(recall);

  useEffect(() => {
    if (!isShort) form.setValue('shortfallReason', '');
  }, [isShort, form]);

  const handleValidSubmit = async (data: RecallReturnFormValues) => {
    setSubmitError(null);
    try {
      await returnMutation.mutateAsync({
        id: recall.id,
        payload: {
          actingCustodianId: recall.subordinateCustodianId,
          returnedOn: data.returnedOn,
          scheduleRef: data.scheduleRef,
          shortfallReason: data.shortfallReason,
          lines: data.lines.map((line) => {
            const serialized = templateById.get(line.templateId)?.certificateDetail?.trackingMode === 'SERIALIZED';
            return {
              templateId: Number(line.templateId),
              quantity: serialized ? null : Number(line.quantity),
              serialFrom: serialized ? line.serialFrom : null,
              serialTo: serialized ? line.serialTo : null,
            };
          }),
        },
      });
      toast.success(tr('Đã trả phiếu {code}, chờ xác nhận.', { code: recall.code }));
      onClose();
    } catch (err) {
      setSubmitError(err);
      if (err instanceof ApiClientError) applyServerFieldErrors(form.setError, err.fieldErrors);
    }
  };

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="data-[side=right]:sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>{tr('Trả ấn chỉ')} — {recall.code}</SheetTitle>
          <SheetDescription>
            {tr('{subordinateCustodian} trả về {superiorCustodian}. Lý do thu hồi: {reason}', {
              subordinateCustodian: getCustodianShortLabel(recall.subordinateCustodianId),
              superiorCustodian: getCustodianShortLabel(recall.superiorCustodianId),
              reason: recall.reason,
            })}
          </SheetDescription>
        </SheetHeader>

        <form
          onSubmit={form.handleSubmit(handleValidSubmit)}
          noValidate
          className="flex min-h-0 flex-1 flex-col"
        >
          <SheetBody>
            <ApiErrorBanner error={submitError} />
            {lastAttempt?.sentBackReason ? (
              <p className="rounded-2xl bg-muted/60 p-3 text-sm">
                {tr('Lần trả trước bị trả lại')}: <strong>{lastAttempt.sentBackReason}</strong>
              </p>
            ) : null}

            <FieldGroup>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field data-invalid={Boolean(errors.returnedOn) || undefined}>
                  <FieldLabel htmlFor="return-date">{tr('Ngày trả')} *</FieldLabel>
                  <Controller
                    control={form.control}
                    name="returnedOn"
                    render={({ field }) => (
                      <DatePicker id="return-date" value={field.value} onValueChange={field.onChange} />
                    )}
                  />
                  {errors.returnedOn ? <FieldError>{errors.returnedOn.message}</FieldError> : null}
                </Field>
                <Field>
                  <FieldLabel htmlFor="return-schedule">{tr('Số bảng kê')}</FieldLabel>
                  <Input id="return-schedule" {...form.register('scheduleRef')} placeholder={tr('Tùy chọn')} />
                </Field>
              </div>
            </FieldGroup>

            {errors.lines?.root ?? errors.lines?.message ? (
              <FieldError>{errors.lines?.root?.message ?? errors.lines?.message}</FieldError>
            ) : null}

            {recall.lines.map((requested) => {
              const templateId = String(requested.templateId);
              const template = templateById.get(templateId);
              const serialized = template?.certificateDetail?.trackingMode === 'SERIALIZED';
              const serialSchema = getSerialSchema(template?.certificateDetail?.serialSchemaId);
              const unit = serialized ? tr('seri') : getPackagingUnitName(template?.managementUnitId);
              const total = totals.get(templateId) ?? 0;
              const holdings = (stockQuery.data?.serialHoldings ?? []).filter(
                (h) => h.templateId === requested.templateId && h.status === 'AVAILABLE',
              );
              const balance = stockQuery.data?.quantityBalances.find((b) => b.templateId === requested.templateId);
              const templateLines = fields
                .map((field, index) => ({ field, index }))
                .filter(({ index }) => values[index]?.templateId === templateId);

              const fillRange = (holding: (typeof holdings)[number]) => {
                if (!serialSchema) return;
                const range = suggestReturnRange(holding, requested.quantity - total, serialSchema);
                const empty = templateLines.find(({ index }) => !values[index].serialFrom && !values[index].serialTo);
                if (empty) {
                  form.setValue(`lines.${empty.index}`, { ...values[empty.index], ...range });
                } else {
                  append({ ...emptyLine(requested.templateId), ...range });
                }
              };

              return (
                <section key={requested.id} className="flex flex-col gap-3 rounded-2xl border bg-card p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <h2 className="font-semibold">
                      {template ? `${template.code} — ${template.name}` : `#${templateId}`}
                    </h2>
                    <span data-testid={`return-total-${templateId}`}>
                      {tr('Trả')} {formatNumber(total)} / {formatNumber(requested.quantity)} {unit}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    {serialized ? (
                      holdings.length === 0 ? (
                        tr('Không còn dải seri khả dụng.')
                      ) : (
                        <>
                          {tr('Dải khả dụng')}:
                          {holdings.map((h) => (
                            <Button
                              key={h.id}
                              type="button"
                              size="xs"
                              variant="secondary"
                              disabled={total >= requested.quantity}
                              onClick={() => fillRange(h)}
                            >
                              {h.serialFrom} → {h.serialTo} ({formatNumber(h.seqTo - h.seqFrom + 1)})
                            </Button>
                          ))}
                        </>
                      )
                    ) : (
                      tr('Khả dụng: {availableQuantity} {unit}', {
                        availableQuantity: formatNumber(balance?.availableQuantity ?? 0),
                        unit,
                      })
                    )}
                  </div>

                  {templateLines.map(({ field, index }) => {
                    const lineErrors = errors.lines?.[index];
                    return (
                      <div key={field.id} className="flex items-start gap-3">
                        {serialized ? (
                          <>
                            <Field data-invalid={Boolean(lineErrors?.serialFrom) || undefined}>
                              <FieldLabel htmlFor={`return-from-${field.id}`}>{tr('Từ seri')} *</FieldLabel>
                              <Input
                                id={`return-from-${field.id}`}
                                aria-label={tr('Từ seri dòng {line}', { line: index + 1 })}
                                placeholder={serialSchema ? describeSerialPattern(serialSchema) : undefined}
                                {...form.register(`lines.${index}.serialFrom`)}
                                aria-invalid={Boolean(lineErrors?.serialFrom) || undefined}
                              />
                              {lineErrors?.serialFrom ? (
                                <FieldError>{lineErrors.serialFrom.message}</FieldError>
                              ) : null}
                            </Field>
                            <Field>
                              <FieldLabel htmlFor={`return-to-${field.id}`}>{tr('Đến seri')} *</FieldLabel>
                              <Input
                                id={`return-to-${field.id}`}
                                aria-label={tr('Đến seri dòng {line}', { line: index + 1 })}
                                {...form.register(`lines.${index}.serialTo`)}
                              />
                            </Field>
                          </>
                        ) : (
                          <Field data-invalid={Boolean(lineErrors?.quantity) || undefined}>
                            <FieldLabel htmlFor={`return-qty-${field.id}`}>{tr('Số lượng trả')} ({unit}) *</FieldLabel>
                            <Input
                              id={`return-qty-${field.id}`}
                              aria-label={tr('Số lượng dòng {line}', { line: index + 1 })}
                              type="number"
                              min={1}
                              {...form.register(`lines.${index}.quantity`)}
                              aria-invalid={Boolean(lineErrors?.quantity) || undefined}
                            />
                            {lineErrors?.quantity ? <FieldError>{lineErrors.quantity.message}</FieldError> : null}
                          </Field>
                        )}
                        {fields.length > 1 ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            className="mt-6"
                            aria-label={tr('Xóa dòng {line}', { line: index + 1 })}
                            onClick={() => remove(index)}
                          >
                            <Trash2 />
                          </Button>
                        ) : null}
                      </div>
                    );
                  })}

                  {serialized || templateLines.length === 0 ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      className="self-start"
                      onClick={() => append(emptyLine(requested.templateId))}
                    >
                      <Plus data-icon="inline-start" />
                      {serialized ? tr('Thêm dải seri') : tr('Thêm dòng')}
                    </Button>
                  ) : null}
                </section>
              );
            })}

            {isShort ? (
              <Field data-invalid={Boolean(errors.shortfallReason) || undefined}>
                <FieldLabel htmlFor="return-shortfall">{tr('Lý do trả thiếu')} *</FieldLabel>
                <Input
                  id="return-shortfall"
                  {...form.register('shortfallReason')}
                  aria-invalid={Boolean(errors.shortfallReason) || undefined}
                />
                {errors.shortfallReason ? <FieldError>{errors.shortfallReason.message}</FieldError> : null}
              </Field>
            ) : null}
          </SheetBody>

          <SheetFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              {tr('Hủy')}
            </Button>
            <Button type="submit" disabled={returnMutation.isPending}>
              {returnMutation.isPending ? <Spinner data-icon="inline-start" /> : null}
              {tr('Trả ấn chỉ')}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
