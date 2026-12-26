import { useMemo, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { format } from 'date-fns';
import { Plus, Trash2 } from 'lucide-react';
import { Controller, useFieldArray, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { ApiClientError } from '@/api/client';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { DatePicker } from '@/components/shared/date-picker';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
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
import { sumAvailableStock } from '@/features/recalls/recall-helpers';
import { useDeclarableCustodians } from '@/hooks/auth';
import { useCustodianStock, useRecordTemporaryDeclaration } from '@/hooks/custody';
import { useTranslate } from '@/i18n/translate';
import { getCustodianShortLabel, getPackagingUnitName, getSerialSchema } from '@/reference-data';
import {
  buildDeclarationFormSchema,
  toDeclarationPayload,
  type DeclarationFormValues,
} from '@/schema/declarationFormSchema';
import type { PublicationTemplate } from '@/types/catalog';
import { todayIsoDate } from '@/utils/date';
import { applyServerFieldErrors } from '@/utils/form-errors';
import { formatNumber } from '@/utils/format';
import { describeSerialPattern } from '@/utils/serial-range';
import { describeSerials, ISSUANCE_SOURCE_LABELS, type DeclarationPrefill } from './declaration-helpers';

interface RecordDeclarationSheetProps {
  custodianId: number;
  templates: PublicationTemplate[];
  prefill: DeclarationPrefill | null;
  onClose: () => void;
}

const EMPTY_LINE = { templateId: '', quantity: '', serialFrom: '', serialTo: '' };

export function RecordDeclarationSheet({ custodianId, templates, prefill, onClose }: RecordDeclarationSheetProps) {
  const tr = useTranslate();
  const recordMutation = useRecordTemporaryDeclaration();
  const holderItems = useDeclarableCustodians().map((c) => ({ value: String(c.id), label: c.shortLabel }));
  const [submitError, setSubmitError] = useState<unknown>(null);
  const templateById = useMemo(() => new Map(templates.map((t) => [String(t.id), t])), [templates]);
  const schema = useMemo(() => buildDeclarationFormSchema(templateById), [templateById]);
  const form = useForm<DeclarationFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      holderCustodianId: prefill
        ? String(prefill.holderCustodianId)
        : holderItems.length === 1
          ? holderItems[0].value
          : '',
      issuedOn: todayIsoDate(),
      issuedTime: format(new Date(), 'HH:mm'),
      source: 'PHONE',
      lines: [
        prefill
          ? { ...EMPTY_LINE, templateId: String(prefill.templateId), serialFrom: prefill.serial }
          : EMPTY_LINE,
      ],
    },
  });
  const errors = form.formState.errors;
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'lines' });
  const lines = form.watch('lines');
  const holderId = Number(form.watch('holderCustodianId')) || null;

  const stockQuery = useCustodianStock(holderId);
  const available = useMemo(() => sumAvailableStock(stockQuery.data), [stockQuery.data]);
  const sourceItems = Object.entries(ISSUANCE_SOURCE_LABELS).map(([value, label]) => ({ value, label: tr(label) }));
  const templateItems = templates
    .filter((t) => available.has(t.id))
    .map((t) => ({ value: String(t.id), label: `${t.code} v${t.version} — ${t.name}` }));

  const handleValidSubmit = async (values: DeclarationFormValues) => {
    setSubmitError(null);
    try {
      await recordMutation.mutateAsync(toDeclarationPayload(values, custodianId, templateById));
      toast.success(tr('Đã khai báo ấn chỉ do {holder} bán.', { holder: getCustodianShortLabel(holderId) }));
      onClose();
    } catch (err) {
      setSubmitError(err);
      if (err instanceof ApiClientError) applyServerFieldErrors(form.setError, err.fieldErrors);
    }
  };

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="flex w-full flex-col overflow-y-auto data-[side=right]:sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>{tr('Khai báo ấn chỉ đã bán')}</SheetTitle>
          <SheetDescription>
            {tr('Ấn chỉ chuyển sang "Đã phát hành" và không còn cấp phát hay thu hồi được.')}
          </SheetDescription>
        </SheetHeader>

        <form
          onSubmit={form.handleSubmit(handleValidSubmit)}
          noValidate
          className="flex flex-1 flex-col gap-4 px-4 pb-4"
        >
          <ApiErrorBanner error={submitError ?? stockQuery.error} />

          <FieldGroup>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field data-invalid={Boolean(errors.holderCustodianId) || undefined}>
                <FieldLabel>{tr('Đơn vị bán')} *</FieldLabel>
                <Controller
                  control={form.control}
                  name="holderCustodianId"
                  render={({ field }) => (
                    <Select
                      items={holderItems}
                      value={field.value}
                      onValueChange={(v) => {
                        if (!v || v === field.value) return;
                        field.onChange(v);
                        form.setValue('lines', [EMPTY_LINE]);
                      }}
                    >
                      <SelectTrigger aria-label={tr('Đơn vị bán')} className="w-full">
                        <SelectValue placeholder={tr('Chọn đơn vị bán')} />
                      </SelectTrigger>
                      <SelectContent alignItemWithTrigger={false}>
                        <SelectGroup>
                          {holderItems.map((i) => (
                            <SelectItem key={i.value} value={i.value}>
                              {i.label}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  )}
                />
                {errors.holderCustodianId ? <FieldError>{errors.holderCustodianId.message}</FieldError> : null}
              </Field>

              <Field data-invalid={Boolean(errors.source) || undefined}>
                <FieldLabel>{tr('Nguồn tin')} *</FieldLabel>
                <Controller
                  control={form.control}
                  name="source"
                  render={({ field }) => (
                    <Select items={sourceItems} value={field.value} onValueChange={(v) => v && field.onChange(v)}>
                      <SelectTrigger aria-label={tr('Nguồn tin')} className="w-full">
                        <SelectValue placeholder={tr('Chọn nguồn tin')} />
                      </SelectTrigger>
                      <SelectContent alignItemWithTrigger={false}>
                        <SelectGroup>
                          {sourceItems.map((i) => (
                            <SelectItem key={i.value} value={i.value}>
                              {i.label}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  )}
                />
                {errors.source ? <FieldError>{errors.source.message}</FieldError> : null}
              </Field>

              <Field data-invalid={Boolean(errors.issuedOn) || undefined}>
                <FieldLabel htmlFor="declaration-date">{tr('Ngày phát hành')} *</FieldLabel>
                <Controller
                  control={form.control}
                  name="issuedOn"
                  render={({ field }) => (
                    <DatePicker id="declaration-date" value={field.value} onValueChange={field.onChange} />
                  )}
                />
                {errors.issuedOn ? <FieldError>{errors.issuedOn.message}</FieldError> : null}
              </Field>

              <Field data-invalid={Boolean(errors.issuedTime) || undefined}>
                <FieldLabel htmlFor="declaration-time">{tr('Giờ phát hành')} *</FieldLabel>
                <Input
                  id="declaration-time"
                  type="time"
                  {...form.register('issuedTime')}
                  aria-invalid={Boolean(errors.issuedTime) || undefined}
                />
                {errors.issuedTime ? <FieldError>{errors.issuedTime.message}</FieldError> : null}
              </Field>
            </div>
          </FieldGroup>

          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">{tr('Ấn chỉ đã bán')} ({fields.length})</h2>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={templateItems.length === 0}
              onClick={() => append(EMPTY_LINE)}
            >
              <Plus data-icon="inline-start" />
              {tr('Thêm dòng')}
            </Button>
          </div>

          {stockQuery.data && templateItems.length === 0 ? (
            <p className="text-sm text-muted-foreground">{tr('Đơn vị bán không còn ấn chỉ khả dụng.')}</p>
          ) : null}

          {fields.map((field, index) => {
            const lineErrors = errors.lines?.[index];
            const template = templateById.get(lines[index]?.templateId ?? '');
            const serialized = template?.certificateDetail?.trackingMode === 'SERIALIZED';
            const serialSchema = getSerialSchema(template?.certificateDetail?.serialSchemaId);
            const holdings = (stockQuery.data?.serialHoldings ?? []).filter(
              (h) => h.templateId === template?.id && h.status === 'AVAILABLE',
            );

            return (
              <div key={field.id} className="flex flex-col gap-3 rounded-lg border bg-card p-3">
                <div className="flex items-start gap-3">
                  <Field className="flex-1" data-invalid={Boolean(lineErrors?.templateId) || undefined}>
                    <FieldLabel>{tr('Mẫu ấn chỉ')} *</FieldLabel>
                    <Controller
                      control={form.control}
                      name={`lines.${index}.templateId`}
                      render={({ field: lineField }) => (
                        <Select
                          items={templateItems}
                          value={lineField.value}
                          onValueChange={(v) => v && lineField.onChange(v)}
                          disabled={templateItems.length === 0}
                        >
                          <SelectTrigger
                            aria-label={tr('Mẫu ấn chỉ dòng {line}', { line: index + 1 })}
                            className="w-full"
                          >
                            <SelectValue placeholder={tr('Chọn mẫu ấn chỉ')} />
                          </SelectTrigger>
                          <SelectContent alignItemWithTrigger={false}>
                            <SelectGroup>
                              {templateItems.map((i) => (
                                <SelectItem key={i.value} value={i.value}>
                                  {i.label}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                      )}
                    />
                    {lineErrors?.templateId ? <FieldError>{lineErrors.templateId.message}</FieldError> : null}
                  </Field>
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

                {template && serialized ? (
                  <>
                    <div className="flex items-start gap-3">
                      <Field data-invalid={Boolean(lineErrors?.serialFrom) || undefined}>
                        <FieldLabel htmlFor={`declaration-from-${field.id}`}>{tr('Từ seri')} *</FieldLabel>
                        <Input
                          id={`declaration-from-${field.id}`}
                          aria-label={tr('Từ seri dòng {line}', { line: index + 1 })}
                          placeholder={serialSchema ? describeSerialPattern(serialSchema) : undefined}
                          {...form.register(`lines.${index}.serialFrom`)}
                          aria-invalid={Boolean(lineErrors?.serialFrom) || undefined}
                        />
                        {lineErrors?.serialFrom ? <FieldError>{lineErrors.serialFrom.message}</FieldError> : null}
                      </Field>
                      <Field>
                        <FieldLabel htmlFor={`declaration-to-${field.id}`}>{tr('Đến seri')}</FieldLabel>
                        <Input
                          id={`declaration-to-${field.id}`}
                          aria-label={tr('Đến seri dòng {line}', { line: index + 1 })}
                          placeholder={tr('Để trống nếu chỉ một tờ')}
                          {...form.register(`lines.${index}.serialTo`)}
                        />
                      </Field>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {holdings.length === 0
                        ? tr('Không còn dải seri khả dụng.')
                        : `${tr('Dải khả dụng')}: ${holdings.map(describeSerials).join(', ')}`}
                    </p>
                  </>
                ) : template ? (
                  <Field data-invalid={Boolean(lineErrors?.quantity) || undefined}>
                    <FieldLabel htmlFor={`declaration-qty-${field.id}`}>
                      {tr('Số lượng')} ({getPackagingUnitName(template.managementUnitId)}) *
                    </FieldLabel>
                    <Input
                      id={`declaration-qty-${field.id}`}
                      aria-label={tr('Số lượng dòng {line}', { line: index + 1 })}
                      type="number"
                      min={1}
                      {...form.register(`lines.${index}.quantity`)}
                      aria-invalid={Boolean(lineErrors?.quantity) || undefined}
                    />
                    <FieldDescription>
                      {tr('Khả dụng: {availableQuantity} {unit}', {
                        availableQuantity: formatNumber(available.get(template.id) ?? 0),
                        unit: getPackagingUnitName(template.managementUnitId),
                      })}
                    </FieldDescription>
                    {lineErrors?.quantity ? <FieldError>{lineErrors.quantity.message}</FieldError> : null}
                  </Field>
                ) : null}
              </div>
            );
          })}

          <SheetFooter className="mt-auto px-0">
            <Button type="button" variant="outline" onClick={onClose}>
              {tr('Hủy')}
            </Button>
            <Button type="submit" disabled={recordMutation.isPending}>
              {recordMutation.isPending ? <Spinner data-icon="inline-start" /> : null}
              {tr('Khai báo đã bán')}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
