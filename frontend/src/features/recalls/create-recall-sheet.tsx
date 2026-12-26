import { useEffect, useMemo, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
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
import { useTranslate } from '@/i18n/translate';
import { useActiveCustodianId, useViewableCustodians } from '@/hooks/auth';
import { useCreateRecall, useCustodianStock, useRecalls } from '@/hooks/custody';
import { getCustodianShortLabel, getPackagingUnitName, getSubordinates } from '@/reference-data';
import { recallRequestFormSchema, type RecallRequestFormValues } from '@/schema/recallFormSchema';
import type { PublicationTemplate } from '@/types/catalog';
import { todayIsoDate } from '@/utils/date';
import { applyServerFieldErrors } from '@/utils/form-errors';
import { formatNumber } from '@/utils/format';
import { sumAvailableStock } from './recall-helpers';

interface CreateRecallSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  templates: PublicationTemplate[];
}

const EMPTY_LINE = { templateId: '', quantity: '' };

export function CreateRecallSheet({ open, onOpenChange, templates }: CreateRecallSheetProps) {
  const tr = useTranslate();
  const superiorId = useActiveCustodianId();
  const createMutation = useCreateRecall();
  const [submitError, setSubmitError] = useState<unknown>(null);
  const subordinates = useMemo(() => getSubordinates(superiorId), [superiorId]);

  const form = useForm<RecallRequestFormValues>({
    resolver: zodResolver(recallRequestFormSchema),
    defaultValues: {
      code: '',
      subordinateCustodianId: '',
      requestedOn: todayIsoDate(),
      dueOn: '',
      reason: '',
      lines: [EMPTY_LINE],
    },
  });
  const errors = form.formState.errors;
  const { fields, append, remove, replace } = useFieldArray({ control: form.control, name: 'lines' });
  const lines = form.watch('lines');
  const subordinateId = Number(form.watch('subordinateCustodianId')) || null;

  useEffect(() => {
    if (!open) return;
    form.reset({
      code: '',
      subordinateCustodianId: subordinates[0] ? String(subordinates[0].id) : '',
      requestedOn: todayIsoDate(),
      dueOn: '',
      reason: '',
      lines: [EMPTY_LINE],
    });
    setSubmitError(null);
  }, [open, subordinates, form]);

  const viewableCustodians = useViewableCustodians();
  const showsStock = viewableCustodians.some((c) => c.id === subordinateId);
  const stockQuery = useCustodianStock(subordinateId, open && showsStock);
  const openRecallsQuery = useRecalls(
    { subordinateCustodianId: subordinateId, status: 'REQUESTED' },
    open && showsStock,
  );
  const available = useMemo(() => sumAvailableStock(stockQuery.data), [stockQuery.data]);
  const requested = useMemo(() => {
    const totals = new Map<number, number>();
    for (const line of (openRecallsQuery.data ?? []).flatMap((r) => r.lines)) {
      totals.set(line.templateId, (totals.get(line.templateId) ?? 0) + line.quantity);
    }
    return totals;
  }, [openRecallsQuery.data]);

  const templateItems = templates
    .filter((t) => !showsStock || available.has(t.id))
    .map((t) => ({
      value: String(t.id),
      label: `${t.code} v${t.version} — ${t.name}${t.status === 'ACTIVE' ? '' : tr(' (ngừng sử dụng)')}`,
    }));
  const subordinateItems = subordinates.map((c) => ({ value: String(c.id), label: c.shortLabel }));

  const handleValidSubmit = async (values: RecallRequestFormValues) => {
    setSubmitError(null);
    try {
      await createMutation.mutateAsync({
        code: values.code,
        superiorCustodianId: superiorId,
        subordinateCustodianId: Number(values.subordinateCustodianId),
        requestedOn: values.requestedOn,
        dueOn: values.dueOn || null,
        reason: values.reason,
        lines: values.lines.map((l) => ({ templateId: Number(l.templateId), quantity: Number(l.quantity) })),
      });
      toast.success(tr('Đã gửi yêu cầu thu hồi {code}.', { code: values.code }));
      onOpenChange(false);
    } catch (err) {
      setSubmitError(err);
      if (err instanceof ApiClientError) applyServerFieldErrors(form.setError, err.fieldErrors);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col overflow-y-auto data-[side=right]:sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>{tr('Lập phiếu thu hồi ấn chỉ')}</SheetTitle>
          <SheetDescription>
            {tr('{superior} yêu cầu đơn vị cấp dưới trực tiếp trả lại ấn chỉ chưa phát hành. Tồn kho chỉ thay đổi khi cấp dưới trả.', {
              superior: getCustodianShortLabel(superiorId),
            })}
          </SheetDescription>
        </SheetHeader>

        <form
          onSubmit={form.handleSubmit(handleValidSubmit)}
          noValidate
          className="flex flex-1 flex-col gap-4 px-4 pb-4"
        >
          <ApiErrorBanner error={submitError} />

          <FieldGroup>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field data-invalid={Boolean(errors.code) || undefined}>
                <FieldLabel htmlFor="recall-code">{tr('Mã phiếu thu hồi')} *</FieldLabel>
                <Input
                  id="recall-code"
                  {...form.register('code')}
                  aria-invalid={Boolean(errors.code) || undefined}
                  placeholder={tr('VD: TH260001')}
                />
                {errors.code ? <FieldError>{errors.code.message}</FieldError> : null}
              </Field>

              <Field data-invalid={Boolean(errors.subordinateCustodianId) || undefined}>
                <FieldLabel>{tr('Thu hồi từ đơn vị')} *</FieldLabel>
                <Controller
                  control={form.control}
                  name="subordinateCustodianId"
                  render={({ field }) => (
                    <Select
                      items={subordinateItems}
                      value={field.value}
                      onValueChange={(v) => {
                        if (!v || v === field.value) return;
                        field.onChange(v);
                        replace([EMPTY_LINE]);
                      }}
                    >
                      <SelectTrigger aria-label={tr('Thu hồi từ đơn vị')} className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent alignItemWithTrigger={false}>
                        <SelectGroup>
                          {subordinateItems.map((i) => (
                            <SelectItem key={i.value} value={i.value}>
                              {i.label}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  )}
                />
                {errors.subordinateCustodianId ? (
                  <FieldError>{errors.subordinateCustodianId.message}</FieldError>
                ) : null}
              </Field>

              <Field data-invalid={Boolean(errors.requestedOn) || undefined}>
                <FieldLabel htmlFor="recall-requested-on">{tr('Ngày yêu cầu')} *</FieldLabel>
                <Controller
                  control={form.control}
                  name="requestedOn"
                  render={({ field }) => (
                    <DatePicker id="recall-requested-on" value={field.value} onValueChange={field.onChange} />
                  )}
                />
                {errors.requestedOn ? <FieldError>{errors.requestedOn.message}</FieldError> : null}
              </Field>

              <Field data-invalid={Boolean(errors.dueOn) || undefined}>
                <FieldLabel htmlFor="recall-due-on">{tr('Hạn trả')}</FieldLabel>
                <Controller
                  control={form.control}
                  name="dueOn"
                  render={({ field }) => (
                    <DatePicker
                      id="recall-due-on"
                      placeholder={tr('Tùy chọn')}
                      value={field.value}
                      onValueChange={field.onChange}
                    />
                  )}
                />
                {errors.dueOn ? <FieldError>{errors.dueOn.message}</FieldError> : null}
              </Field>
            </div>

            <Field data-invalid={Boolean(errors.reason) || undefined}>
              <FieldLabel htmlFor="recall-reason">{tr('Lý do thu hồi')} *</FieldLabel>
              <Input
                id="recall-reason"
                {...form.register('reason')}
                aria-invalid={Boolean(errors.reason) || undefined}
              />
              {errors.reason ? <FieldError>{errors.reason.message}</FieldError> : null}
            </Field>
          </FieldGroup>

          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">{tr('Ấn chỉ cần thu hồi')} ({fields.length})</h2>
            <Button type="button" variant="outline" size="sm" onClick={() => append(EMPTY_LINE)}>
              <Plus data-icon="inline-start" />
              {tr('Thêm dòng')}
            </Button>
          </div>
          {showsStock && stockQuery.data && templateItems.length === 0 ? (
            <p className="text-sm text-muted-foreground">{tr('Đơn vị này không còn ấn chỉ khả dụng để thu hồi.')}</p>
          ) : null}

          {fields.map((field, index) => {
            const lineErrors = errors.lines?.[index];
            const template = templates.find((t) => String(t.id) === lines[index]?.templateId);
            const unit =
              template?.certificateDetail?.trackingMode === 'SERIALIZED'
                ? tr('seri')
                : getPackagingUnitName(template?.managementUnitId);
            const alreadyRequested = template ? (requested.get(template.id) ?? 0) : 0;

            return (
              <div key={field.id} className="flex items-start gap-3 rounded-lg border bg-card p-3">
                <Field className="flex-1" data-invalid={Boolean(lineErrors?.templateId) || undefined}>
                  <FieldLabel>{tr('Mẫu ấn chỉ')} *</FieldLabel>
                  <Controller
                    control={form.control}
                    name={`lines.${index}.templateId`}
                    render={({ field: lineField }) => (
                      <Select items={templateItems} value={lineField.value} onValueChange={(v) => v && lineField.onChange(v)}>
                        <SelectTrigger aria-label={tr('Mẫu ấn chỉ dòng {line}', {
                          line: index + 1,
                        })} className="w-full">
                          <SelectValue placeholder={showsStock ? tr('Chọn mẫu đang tồn kho') : tr('Chọn mẫu ấn chỉ')} />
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

                <Field className="w-56" data-invalid={Boolean(lineErrors?.quantity) || undefined}>
                  <FieldLabel htmlFor={`recall-qty-${field.id}`}>
                    {tr('Số lượng')}{template ? ` (${unit})` : ''} *
                  </FieldLabel>
                  <Input
                    id={`recall-qty-${field.id}`}
                    aria-label={tr('Số lượng dòng {line}', { line: index + 1 })}
                    type="number"
                    min={1}
                    {...form.register(`lines.${index}.quantity`)}
                    aria-invalid={Boolean(lineErrors?.quantity) || undefined}
                  />
                  {template && showsStock ? (
                    <FieldDescription>
                      {tr('Khả dụng')} {formatNumber(available.get(template.id) ?? 0)}
                      {alreadyRequested > 0 ? tr(', phiếu khác đã yêu cầu {alreadyRequested}', {
                        alreadyRequested: formatNumber(alreadyRequested),
                      }) : ''}
                    </FieldDescription>
                  ) : null}
                  {lineErrors?.quantity ? <FieldError>{lineErrors.quantity.message}</FieldError> : null}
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
            );
          })}

          <SheetFooter className="mt-auto px-0">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {tr('Hủy')}
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? <Spinner data-icon="inline-start" /> : null}
              {tr('Gửi yêu cầu thu hồi')}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
