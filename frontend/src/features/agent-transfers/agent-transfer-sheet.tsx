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
import { Sheet, SheetBody, SheetContent, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Spinner } from '@/components/ui/spinner';
import { useCustodianStock, useRecordAgentTransfer } from '@/hooks/custody';
import { useTranslate } from '@/i18n/translate';
import {
  buildAgentTransferFormSchema,
  toAgentTransferPayload,
  type AgentTransferFormValues,
} from '@/schema/agentTransferFormSchema';
import type { PublicationTemplate } from '@/types/catalog';
import type { AgentRef, AgentTransferDirection } from '@/types/custody';
import { todayIsoDate } from '@/utils/date';
import { applyServerFieldErrors } from '@/utils/form-errors';
import { AgentPicker } from './agent-picker';
import { describeAgent, getFreeStock, TRANSFER_DIRECTION_LABELS } from './agent-stock';
import { StockLinesEditor } from './stock-lines-editor';

interface AgentTransferSheetProps {
  direction: AgentTransferDirection;
  custodianId: number;
  templates: PublicationTemplate[];
  agent: AgentRef | null;
  onClose: () => void;
}

const EMPTY_LINE = { templateId: '', quantity: '', serialFrom: '', serialTo: '' };

export function AgentTransferSheet({
  direction,
  custodianId,
  templates,
  agent: initialAgent,
  onClose,
}: AgentTransferSheetProps) {
  const tr = useTranslate();
  const isToAgent = direction === 'TO_AGENT';
  const mutation = useRecordAgentTransfer();
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [agent, setAgent] = useState<AgentRef | null>(initialAgent);
  const templateById = useMemo(() => new Map(templates.map((t) => [String(t.id), t])), [templates]);
  const schema = useMemo(() => buildAgentTransferFormSchema(templateById), [templateById]);
  const form = useForm<AgentTransferFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      code: '',
      retailAgentId: initialAgent ? String(initialAgent.id) : '',
      transferredOn: todayIsoDate(),
      note: '',
      lines: [EMPTY_LINE],
    },
  });
  const errors = form.formState.errors;

  const stockQuery = useCustodianStock(custodianId);
  const free = useMemo(
    () => (stockQuery.data && (isToAgent || agent) ? getFreeStock(stockQuery.data, isToAgent ? null : agent!.id) : null),
    [stockQuery.data, isToAgent, agent],
  );
  const holdingAgents = (stockQuery.data?.agents ?? []).filter(
    (a) => getFreeStock(stockQuery.data, a.id).totals.size > 0,
  );
  const agentItems = holdingAgents.map((a) => ({ value: String(a.id), label: describeAgent(a) }));
  const usableTemplates = isToAgent ? templates.filter((t) => t.status === 'ACTIVE') : templates;

  const pickAgent = (next: AgentRef | null) => {
    setAgent(next);
    form.setValue('retailAgentId', next ? String(next.id) : '', { shouldValidate: next !== null });
    if (!isToAgent) form.setValue('lines', [EMPTY_LINE]);
  };

  const handleValidSubmit = async (values: AgentTransferFormValues) => {
    setSubmitError(null);
    try {
      await mutation.mutateAsync(toAgentTransferPayload(values, direction, custodianId, templateById));
      const params = { agent: agent ? describeAgent(agent) : '' };
      toast.success(
        isToAgent
          ? tr('Đã giao ấn chỉ cho đại lý {agent}.', params)
          : tr('Đã nhận lại ấn chỉ từ đại lý {agent}.', params),
      );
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
          <SheetTitle>{tr(TRANSFER_DIRECTION_LABELS[direction])}</SheetTitle>
        </SheetHeader>

        <form
          onSubmit={form.handleSubmit(handleValidSubmit)}
          noValidate
          className="flex min-h-0 flex-1 flex-col"
        >
          <SheetBody>
            <ApiErrorBanner error={submitError ?? stockQuery.error} />

            <FieldGroup>
              <Field data-invalid={Boolean(errors.retailAgentId) || undefined}>
                <FieldLabel htmlFor="transfer-agent">{tr('Đại lý')} *</FieldLabel>
                {isToAgent ? (
                  <AgentPicker
                    id="transfer-agent"
                    custodianId={custodianId}
                    value={agent}
                    invalid={Boolean(errors.retailAgentId)}
                    onChange={pickAgent}
                  />
                ) : (
                  <Select
                    items={agentItems}
                    value={agent ? String(agent.id) : ''}
                    onValueChange={(v) => {
                      if (!v || v === String(agent?.id)) return;
                      pickAgent(holdingAgents.find((a) => String(a.id) === v) ?? null);
                    }}
                  >
                    <SelectTrigger id="transfer-agent" aria-label={tr('Đại lý')} className="w-full">
                      <SelectValue placeholder={tr('Chọn đại lý')} />
                    </SelectTrigger>
                    <SelectContent alignItemWithTrigger={false}>
                      <SelectGroup>
                        {agentItems.map((i) => (
                          <SelectItem key={i.value} value={i.value}>
                            {i.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                )}
                {errors.retailAgentId ? <FieldError>{errors.retailAgentId.message}</FieldError> : null}
              </Field>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field data-invalid={Boolean(errors.code) || undefined}>
                  <FieldLabel htmlFor="transfer-code">{tr('Mã phiếu')} *</FieldLabel>
                  <Input
                    id="transfer-code"
                    placeholder={tr('VD: GDL260001')}
                    {...form.register('code')}
                    aria-invalid={Boolean(errors.code) || undefined}
                  />
                  {errors.code ? <FieldError>{errors.code.message}</FieldError> : null}
                </Field>

                <Field data-invalid={Boolean(errors.transferredOn) || undefined}>
                  <FieldLabel htmlFor="transfer-date">{tr('Ngày giao nhận')} *</FieldLabel>
                  <Controller
                    control={form.control}
                    name="transferredOn"
                    render={({ field }) => (
                      <DatePicker id="transfer-date" value={field.value} onValueChange={field.onChange} />
                    )}
                  />
                  {errors.transferredOn ? <FieldError>{errors.transferredOn.message}</FieldError> : null}
                </Field>
              </div>

              <Field>
                <FieldLabel htmlFor="transfer-note">{tr('Ghi chú')}</FieldLabel>
                <Input id="transfer-note" {...form.register('note')} />
              </Field>
            </FieldGroup>

            <FormProvider {...form}>
              <StockLinesEditor
                title={tr('Ấn chỉ giao nhận')}
                emptyText={isToAgent ? tr('Đơn vị không còn ấn chỉ khả dụng.') : tr('Đại lý này không còn giữ ấn chỉ.')}
                templates={usableTemplates}
                stock={free}
              />
            </FormProvider>
          </SheetBody>

          <SheetFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              {tr('Hủy')}
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? <Spinner data-icon="inline-start" /> : null}
              {isToAgent ? tr('Giao cho đại lý') : tr('Nhận lại')}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
