import { useMemo, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, FormProvider, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { ApiClientError } from '@/api/client';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { DatePicker } from '@/components/shared/date-picker';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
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
import { describeAgent, getFreeStock } from '@/features/agent-transfers/agent-stock';
import { StockLinesEditor } from '@/features/agent-transfers/stock-lines-editor';
import { useCustodianStock, useRecordLossReport } from '@/hooks/custody';
import { useTranslate } from '@/i18n/translate';
import { getCustodianShortLabel } from '@/reference-data';
import { buildLossFormSchema, HELD_BY_UNIT, toLossPayload, type LossFormValues } from '@/schema/lossFormSchema';
import type { PublicationTemplate } from '@/types/catalog';
import { todayIsoDate } from '@/utils/date';
import { applyServerFieldErrors } from '@/utils/form-errors';
import { LOSS_KIND_LABELS } from './loss-helpers';

interface RecordLossSheetProps {
  custodianId: number;
  templates: PublicationTemplate[];
  onClose: () => void;
}

const EMPTY_LINE = { templateId: '', quantity: '', serialFrom: '', serialTo: '' };

export function RecordLossSheet({ custodianId, templates, onClose }: RecordLossSheetProps) {
  const tr = useTranslate();
  const recordMutation = useRecordLossReport();
  const [submitError, setSubmitError] = useState<unknown>(null);
  const templateById = useMemo(() => new Map(templates.map((t) => [String(t.id), t])), [templates]);
  const schema = useMemo(() => buildLossFormSchema(templateById), [templateById]);
  const form = useForm<LossFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      kind: 'LOST',
      retailAgentId: HELD_BY_UNIT,
      discoveredOn: todayIsoDate(),
      reason: '',
      lines: [EMPTY_LINE],
    },
  });
  const errors = form.formState.errors;

  const stockQuery = useCustodianStock(custodianId);
  const holder = form.watch('retailAgentId');
  const agentId = holder === HELD_BY_UNIT ? null : Number(holder);
  const free = useMemo(() => getFreeStock(stockQuery.data, agentId), [stockQuery.data, agentId]);
  const agents = stockQuery.data?.agents ?? [];
  const holderItems = [
    { value: HELD_BY_UNIT, label: tr('Kho đơn vị') },
    ...agents
      .filter((a) => a.id === agentId || getFreeStock(stockQuery.data, a.id).totals.size > 0)
      .map((a) => ({ value: String(a.id), label: describeAgent(a) })),
  ];
  const kindItems = Object.entries(LOSS_KIND_LABELS).map(([value, label]) => ({ value, label: tr(label) }));

  const handleValidSubmit = async (values: LossFormValues) => {
    setSubmitError(null);
    try {
      const code = await recordMutation.mutateAsync(toLossPayload(values, custodianId, templateById));
      toast.success(tr('Đã lập phiếu {code}.', { code }));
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
          <SheetTitle>{tr('Lập phiếu mất, hỏng')}</SheetTitle>
          <SheetDescription>{getCustodianShortLabel(custodianId)}</SheetDescription>
        </SheetHeader>

        <form
          onSubmit={form.handleSubmit(handleValidSubmit)}
          noValidate
          className="flex min-h-0 flex-1 flex-col"
        >
          <SheetBody>
            <ApiErrorBanner error={submitError ?? stockQuery.error} />

            <FieldGroup>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel>{tr('Loại phiếu')} *</FieldLabel>
                  <Controller
                    control={form.control}
                    name="kind"
                    render={({ field }) => (
                      <Select
                        items={kindItems}
                        value={field.value}
                        onValueChange={(v) => v && field.onChange(v)}
                      >
                        <SelectTrigger aria-label={tr('Loại phiếu')} className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent alignItemWithTrigger={false}>
                          <SelectGroup>
                            {kindItems.map((i) => (
                              <SelectItem key={i.value} value={i.value}>
                                {i.label}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    )}
                  />
                </Field>

                <Field>
                  <FieldLabel>{tr('Nơi giữ')} *</FieldLabel>
                  <Controller
                    control={form.control}
                    name="retailAgentId"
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
                        <SelectTrigger aria-label={tr('Nơi giữ')} className="w-full">
                          <SelectValue />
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
                </Field>

                <Field data-invalid={Boolean(errors.discoveredOn) || undefined}>
                  <FieldLabel htmlFor="loss-date">{tr('Ngày phát hiện')} *</FieldLabel>
                  <Controller
                    control={form.control}
                    name="discoveredOn"
                    render={({ field }) => (
                      <DatePicker id="loss-date" value={field.value} onValueChange={field.onChange} />
                    )}
                  />
                  {errors.discoveredOn ? <FieldError>{errors.discoveredOn.message}</FieldError> : null}
                </Field>

                <Field data-invalid={Boolean(errors.reason) || undefined}>
                  <FieldLabel htmlFor="loss-reason">{tr('Lý do')} *</FieldLabel>
                  <Input
                    id="loss-reason"
                    {...form.register('reason')}
                    aria-invalid={Boolean(errors.reason) || undefined}
                  />
                  {errors.reason ? <FieldError>{errors.reason.message}</FieldError> : null}
                </Field>
              </div>
            </FieldGroup>

            <FormProvider {...form}>
              <StockLinesEditor
                title={tr('Ấn chỉ mất, hỏng')}
                emptyText={agentId ? tr('Đại lý này không còn giữ ấn chỉ.') : tr('Kho không còn ấn chỉ khả dụng.')}
                templates={templates}
                stock={stockQuery.data ? free : null}
              />
            </FormProvider>
          </SheetBody>

          <SheetFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              {tr('Hủy')}
            </Button>
            <Button type="submit" disabled={recordMutation.isPending}>
              {recordMutation.isPending ? <Spinner data-icon="inline-start" /> : null}
              {tr('Lập phiếu')}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
