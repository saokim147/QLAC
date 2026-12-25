import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { ApiClientError } from '@/api/client';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { DatePicker } from '@/components/shared/date-picker';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { useTerminateAgencyContract } from '@/hooks/custody';
import { useTranslate } from '@/i18n/translate';
import { buildTerminationFormSchema, type TerminationFormValues } from '@/schema/agentFormSchema';
import type { AgencyContract, RetailAgent } from '@/types/custody';
import { todayIsoDate } from '@/utils/date';
import { applyServerFieldErrors } from '@/utils/form-errors';

interface TerminateContractDialogProps {
  agent: RetailAgent;
  contract: AgencyContract;
  onClose: () => void;
}

export function TerminateContractDialog({ agent, contract, onClose }: TerminateContractDialogProps) {
  const tr = useTranslate();
  const mutation = useTerminateAgencyContract();
  const form = useForm<TerminationFormValues>({
    resolver: zodResolver(buildTerminationFormSchema(contract)),
    defaultValues: { terminatedOn: todayIsoDate(), reason: '' },
  });
  const errors = form.formState.errors;

  const handleValidSubmit = async (values: TerminationFormValues) => {
    try {
      await mutation.mutateAsync({ agentId: agent.id, contractId: contract.id, payload: values });
      toast.success(tr('Đã chấm dứt hợp đồng {contract}.', { contract: contract.contractNumber }));
      onClose();
    } catch (err) {
      if (err instanceof ApiClientError) applyServerFieldErrors(form.setError, err.fieldErrors);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{tr('Chấm dứt hợp đồng {contract}', { contract: contract.contractNumber })}</DialogTitle>
          <DialogDescription>
            {tr('Đại lý {agent} không còn được tính là có hợp đồng kể từ ngày chấm dứt. Không hoàn tác được.', {
              agent: `${agent.code} — ${agent.name}`,
            })}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={form.handleSubmit(handleValidSubmit)} noValidate className="flex flex-col gap-4">
          <ApiErrorBanner error={mutation.error} />
          <Field data-invalid={Boolean(errors.terminatedOn) || undefined}>
            <FieldLabel htmlFor="terminated-on">{tr('Ngày chấm dứt')} *</FieldLabel>
            <Controller
              control={form.control}
              name="terminatedOn"
              render={({ field }) => (
                <DatePicker id="terminated-on" value={field.value} onValueChange={field.onChange} />
              )}
            />
            {errors.terminatedOn ? <FieldError>{errors.terminatedOn.message}</FieldError> : null}
          </Field>
          <Field data-invalid={Boolean(errors.reason) || undefined}>
            <FieldLabel htmlFor="termination-reason">{tr('Lý do')} *</FieldLabel>
            <Input
              id="termination-reason"
              {...form.register('reason')}
              aria-invalid={Boolean(errors.reason) || undefined}
            />
            {errors.reason ? <FieldError>{errors.reason.message}</FieldError> : null}
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {tr('Đóng')}
            </Button>
            <Button type="submit" variant="destructive" disabled={mutation.isPending}>
              {mutation.isPending ? <Spinner data-icon="inline-start" /> : null}
              {tr('Chấm dứt hợp đồng')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
