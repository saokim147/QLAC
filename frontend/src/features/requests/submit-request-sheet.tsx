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
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Spinner } from '@/components/ui/spinner';
import { AgentCodeHint } from '@/features/agents/agent-code-hint';
import { sumAvailableStock } from '@/features/recalls/recall-helpers';
import { useTranslate } from '@/i18n/translate';
import { useCustodianStock, useSubmitAllocationRequest } from '@/hooks/custody';
import { getCustodianShortLabel, getPackagingUnitName } from '@/reference-data';
import { allocationRequestFormSchema, type AllocationRequestFormValues } from '@/schema/requestFormSchema';
import type { PublicationTemplate } from '@/types/catalog';
import { todayIsoDate } from '@/utils/date';
import { applyServerFieldErrors } from '@/utils/form-errors';
import { formatNumber } from '@/utils/format';

interface SubmitRequestSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  custodianId: number;
  superiorId: number;
  templates: PublicationTemplate[];
}

const EMPTY_LINE = { templateId: '', quantity: '' };
const emptyForm = (): AllocationRequestFormValues => ({
  code: '',
  requestedOn: todayIsoDate(),
  receivingAgentCode: '',
  note: '',
  lines: [EMPTY_LINE],
});

export function SubmitRequestSheet({
  open,
  onOpenChange,
  custodianId,
  superiorId,
  templates,
}: SubmitRequestSheetProps) {
  const tr = useTranslate();
  const submitMutation = useSubmitAllocationRequest();
  const [submitError, setSubmitError] = useState<unknown>(null);
  const form = useForm<AllocationRequestFormValues>({
    resolver: zodResolver(allocationRequestFormSchema),
    defaultValues: emptyForm(),
  });
  const errors = form.formState.errors;
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'lines' });
  const lines = form.watch('lines');

  useEffect(() => {
    if (!open) return;
    form.reset(emptyForm());
    setSubmitError(null);
  }, [open, custodianId, form]);

  const stockQuery = useCustodianStock(custodianId, open);
  const available = useMemo(() => sumAvailableStock(stockQuery.data), [stockQuery.data]);
  const templateItems = templates
    .filter((t) => t.status === 'ACTIVE')
    .map((t) => ({ value: String(t.id), label: `${t.code} v${t.version} — ${t.name}` }));

  const handleValidSubmit = async (values: AllocationRequestFormValues) => {
    setSubmitError(null);
    try {
      await submitMutation.mutateAsync({
        code: values.code,
        requestingCustodianId: custodianId,
        requestedOn: values.requestedOn,
        receivingAgentCode: values.receivingAgentCode,
        note: values.note,
        lines: values.lines.map((l) => ({ templateId: Number(l.templateId), quantity: Number(l.quantity) })),
      });
      toast.success(tr('Đã gửi đề nghị {code} đến {superior}.', {
        code: values.code,
        superior: getCustodianShortLabel(superiorId),
      }));
      onOpenChange(false);
    } catch (err) {
      setSubmitError(err);
      if (err instanceof ApiClientError) applyServerFieldErrors(form.setError, err.fieldErrors);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="data-[side=right]:sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>{tr('Lập đề nghị')}</SheetTitle>
          <SheetDescription>
            {tr('Gửi đến {superior}. Cấp trên chọn dải seri khi cấp.', {
              superior: getCustodianShortLabel(superiorId),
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

            <FieldGroup>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Field data-invalid={Boolean(errors.code) || undefined}>
                  <FieldLabel htmlFor="request-code">{tr('Mã đề nghị')} *</FieldLabel>
                  <Input
                    id="request-code"
                    {...form.register('code')}
                    aria-invalid={Boolean(errors.code) || undefined}
                    placeholder={tr('VD: DN260001')}
                  />
                  {errors.code ? <FieldError>{errors.code.message}</FieldError> : null}
                </Field>

                <Field data-invalid={Boolean(errors.requestedOn) || undefined}>
                  <FieldLabel htmlFor="request-date">{tr('Ngày đề nghị')} *</FieldLabel>
                  <Controller
                    control={form.control}
                    name="requestedOn"
                    render={({ field }) => (
                      <DatePicker id="request-date" value={field.value} onValueChange={field.onChange} />
                    )}
                  />
                  {errors.requestedOn ? <FieldError>{errors.requestedOn.message}</FieldError> : null}
                </Field>

                <Field>
                  <FieldLabel htmlFor="request-agent">{tr('Mã đại lý nhận')}</FieldLabel>
                  <Input
                    id="request-agent"
                    {...form.register('receivingAgentCode')}
                    placeholder={tr('VD: DL-AG-01')}
                  />
                  <AgentCodeHint
                    code={form.watch('receivingAgentCode')}
                    onPick={(code) => form.setValue('receivingAgentCode', code)}
                  />
                </Field>
              </div>

              <Field>
                <FieldLabel htmlFor="request-note">{tr('Ghi chú')}</FieldLabel>
                <Input id="request-note" {...form.register('note')} placeholder={tr('Tùy chọn')} />
              </Field>
            </FieldGroup>

            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">{tr('Ấn chỉ đề nghị')} ({fields.length})</h2>
              <Button type="button" variant="outline" size="sm" onClick={() => append(EMPTY_LINE)}>
                <Plus data-icon="inline-start" />
                {tr('Thêm dòng')}
              </Button>
            </div>

            {fields.map((field, index) => {
              const lineErrors = errors.lines?.[index];
              const template = templates.find((t) => String(t.id) === lines[index]?.templateId);
              const isSerialized = template?.certificateDetail?.trackingMode === 'SERIALIZED';
              const unit = isSerialized ? tr('số seri') : getPackagingUnitName(template?.managementUnitId);

              return (
                <div key={field.id} className="flex items-start gap-3 rounded-2xl border bg-card p-3">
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
                        >
                          <SelectTrigger aria-label={tr('Mẫu ấn chỉ dòng {line}', {
                            line: index + 1,
                          })} className="w-full">
                            <SelectValue placeholder={tr('Chọn mẫu')} />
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
                    <FieldLabel htmlFor={`request-qty-${field.id}`}>
                      {tr('Số lượng')}{template ? ` (${unit})` : ''} *
                    </FieldLabel>
                    <Input
                      id={`request-qty-${field.id}`}
                      aria-label={tr('Số lượng dòng {line}', { line: index + 1 })}
                      type="number"
                      min={1}
                      {...form.register(`lines.${index}.quantity`)}
                      aria-invalid={Boolean(lineErrors?.quantity) || undefined}
                    />
                    {template ? (
                      <FieldDescription>
                        {isSerialized ? tr('Nhập số tờ, không phải số quyển. ') : ''}
                        {tr('Đơn vị bạn còn')} {formatNumber(available.get(template.id) ?? 0)}.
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
          </SheetBody>

          <SheetFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {tr('Hủy')}
            </Button>
            <Button type="submit" disabled={submitMutation.isPending}>
              {submitMutation.isPending ? <Spinner data-icon="inline-start" /> : null}
              {tr('Gửi đề nghị')}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
