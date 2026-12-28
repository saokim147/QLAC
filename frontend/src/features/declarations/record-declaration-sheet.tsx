import { useMemo, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { format } from 'date-fns';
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
import { useDeclarableCustodians } from '@/hooks/auth';
import { useCustodianStock, useRecordTemporaryDeclaration } from '@/hooks/custody';
import { useTranslate } from '@/i18n/translate';
import { getCustodianShortLabel } from '@/reference-data';
import {
  buildDeclarationFormSchema,
  SOLD_BY_UNIT,
  toDeclarationPayload,
  type DeclarationFormValues,
} from '@/schema/declarationFormSchema';
import type { PublicationTemplate } from '@/types/catalog';
import { todayIsoDate } from '@/utils/date';
import { applyServerFieldErrors } from '@/utils/form-errors';
import { ISSUANCE_SOURCE_LABELS, type DeclarationPrefill } from './declaration-helpers';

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
      retailAgentId: prefill?.retailAgentId ? String(prefill.retailAgentId) : SOLD_BY_UNIT,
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
  const holderId = Number(form.watch('holderCustodianId')) || null;

  const stockQuery = useCustodianStock(holderId);
  const seller = form.watch('retailAgentId');
  const agentId = seller === SOLD_BY_UNIT ? null : Number(seller);
  const free = useMemo(() => getFreeStock(stockQuery.data, agentId), [stockQuery.data, agentId]);
  const agents = stockQuery.data?.agents ?? [];
  const agent = agents.find((a) => a.id === agentId);
  const sellerItems = [
    { value: SOLD_BY_UNIT, label: tr('Đơn vị tự bán') },
    ...agents
      .filter((a) => a.id === agentId || getFreeStock(stockQuery.data, a.id).totals.size > 0)
      .map((a) => ({ value: String(a.id), label: describeAgent(a) })),
  ];
  const sourceItems = Object.entries(ISSUANCE_SOURCE_LABELS).map(([value, label]) => ({ value, label: tr(label) }));

  const handleValidSubmit = async (values: DeclarationFormValues) => {
    setSubmitError(null);
    try {
      await recordMutation.mutateAsync(toDeclarationPayload(values, custodianId, templateById));
      toast.success(tr('Đã khai báo ấn chỉ do {holder} bán.', {
        holder: agent ? describeAgent(agent) : getCustodianShortLabel(holderId),
      }));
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
          <SheetTitle>{tr('Khai báo đã bán')}</SheetTitle>
          <SheetDescription>
            {tr('Ấn chỉ đã khai báo không cấp phát hay thu hồi được.')}
          </SheetDescription>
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
                          form.setValue('retailAgentId', SOLD_BY_UNIT);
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

                <Field data-invalid={Boolean(errors.retailAgentId) || undefined}>
                  <FieldLabel>{tr('Người bán')} *</FieldLabel>
                  <Controller
                    control={form.control}
                    name="retailAgentId"
                    render={({ field }) => (
                      <Select
                        items={sellerItems}
                        value={field.value}
                        onValueChange={(v) => {
                          if (!v || v === field.value) return;
                          field.onChange(v);
                          form.setValue('lines', [EMPTY_LINE]);
                        }}
                      >
                        <SelectTrigger aria-label={tr('Người bán')} className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent alignItemWithTrigger={false}>
                          <SelectGroup>
                            {sellerItems.map((i) => (
                              <SelectItem key={i.value} value={i.value}>
                                {i.label}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    )}
                  />
                  {errors.retailAgentId ? <FieldError>{errors.retailAgentId.message}</FieldError> : null}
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

            <FormProvider {...form}>
              <StockLinesEditor
                title={tr('Ấn chỉ đã bán')}
                emptyText={agentId ? tr('Đại lý này không còn giữ ấn chỉ.') : tr('Đơn vị bán không còn ấn chỉ khả dụng.')}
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
              {tr('Khai báo đã bán')}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
