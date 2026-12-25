import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { ApiClientError } from '@/api/client';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Spinner } from '@/components/ui/spinner';
import { useAddAgencyContract } from '@/hooks/custody';
import { useTranslate } from '@/i18n/translate';
import { contractFormSchema, toContractPayload, type ContractFormValues } from '@/schema/agentFormSchema';
import type { RetailAgent } from '@/types/custody';
import { todayIsoDate } from '@/utils/date';
import { applyServerFieldErrors } from '@/utils/form-errors';
import { ContractFields } from './contract-fields';

interface ContractDialogProps {
  agent: RetailAgent;
  onClose: () => void;
}

export function ContractDialog({ agent, onClose }: ContractDialogProps) {
  const tr = useTranslate();
  const mutation = useAddAgencyContract();
  const form = useForm<ContractFormValues>({
    resolver: zodResolver(contractFormSchema),
    defaultValues: { contractNumber: '', startsOn: todayIsoDate(), endsOn: '' },
  });

  const handleValidSubmit = async (values: ContractFormValues) => {
    try {
      await mutation.mutateAsync({ agentId: agent.id, payload: toContractPayload(values) });
      toast.success(tr('Đã thêm hợp đồng {contract}.', { contract: values.contractNumber }));
      onClose();
    } catch (err) {
      if (err instanceof ApiClientError) applyServerFieldErrors(form.setError, err.fieldErrors);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{tr('Thêm hợp đồng cho {agent}', { agent: `${agent.code} — ${agent.name}` })}</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit(handleValidSubmit)} noValidate className="flex flex-col gap-4">
          <ApiErrorBanner error={mutation.error} />
          <ContractFields control={form.control} register={form.register} errors={form.formState.errors} required />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {tr('Hủy')}
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? <Spinner data-icon="inline-start" /> : null}
              {tr('Lưu hợp đồng')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
