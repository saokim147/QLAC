import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm, type Control, type UseFormRegister } from 'react-hook-form';
import { toast } from 'sonner';
import { ApiClientError } from '@/api/client';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { FilterSelect } from '@/components/shared/filter-select';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { useRegisterRetailAgent, useUpdateRetailAgent } from '@/hooks/custody';
import { useTranslate } from '@/i18n/translate';
import { CUSTODIANS } from '@/reference-data';
import {
  agentFormSchema,
  toContractPayload,
  type AgentFormValues,
  type ContractFormValues,
} from '@/schema/agentFormSchema';
import type { RetailAgent } from '@/types/custody';
import { applyServerFieldErrors } from '@/utils/form-errors';
import { ContractFields } from './contract-fields';

interface AgentDialogProps {
  agent: RetailAgent | null;
  defaultCustodianId: number;
  onClose: () => void;
}

const CONTRACT_PREFIX = /^contract\./i;

export function AgentDialog({ agent, defaultCustodianId, onClose }: AgentDialogProps) {
  const tr = useTranslate();
  const registerMutation = useRegisterRetailAgent();
  const updateMutation = useUpdateRetailAgent();
  const mutation = agent ? updateMutation : registerMutation;
  const form = useForm<AgentFormValues>({
    resolver: zodResolver(agentFormSchema),
    defaultValues: {
      code: agent?.code ?? '',
      name: agent?.name ?? '',
      managingCustodianId: String(agent?.managingCustodianId ?? defaultCustodianId),
      contractNumber: '',
      startsOn: '',
      endsOn: '',
    },
  });
  const errors = form.formState.errors;
  const custodianItems = CUSTODIANS.map((c) => ({ value: String(c.id), label: c.shortLabel }));

  const handleValidSubmit = async (values: AgentFormValues) => {
    const details = { name: values.name, managingCustodianId: Number(values.managingCustodianId) };
    try {
      if (agent) {
        await updateMutation.mutateAsync({ id: agent.id, payload: details });
      } else {
        await registerMutation.mutateAsync({
          ...details,
          code: values.code,
          contract: values.contractNumber === '' ? null : toContractPayload(values),
        });
      }
      toast.success(tr('Đã lưu đại lý {code}.', { code: values.code.toUpperCase() }));
      onClose();
    } catch (err) {
      if (err instanceof ApiClientError) {
        applyServerFieldErrors(
          form.setError,
          Object.fromEntries(
            Object.entries(err.fieldErrors).map(([field, message]) => [field.replace(CONTRACT_PREFIX, ''), message]),
          ),
        );
      }
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{agent ? tr('Sửa đại lý {code}', { code: agent.code }) : tr('Thêm đại lý')}</DialogTitle>
          <DialogDescription>
            {tr('Tra cứu đại lý và kiểm tra hợp đồng trước khi cấp ấn chỉ cho đại lý mới.')}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={form.handleSubmit(handleValidSubmit)} noValidate className="flex flex-col gap-4">
          <ApiErrorBanner error={mutation.error} />
          <Field data-invalid={Boolean(errors.code) || undefined}>
            <FieldLabel htmlFor="agent-code">{tr('Mã đại lý')} *</FieldLabel>
            <Input
              id="agent-code"
              {...form.register('code')}
              readOnly={agent !== null}
              aria-invalid={Boolean(errors.code) || undefined}
              placeholder="DL-AG-01"
            />
            {errors.code ? <FieldError>{errors.code.message}</FieldError> : null}
          </Field>
          <Field data-invalid={Boolean(errors.name) || undefined}>
            <FieldLabel htmlFor="agent-name">{tr('Tên đại lý')} *</FieldLabel>
            <Input id="agent-name" {...form.register('name')} aria-invalid={Boolean(errors.name) || undefined} />
            {errors.name ? <FieldError>{errors.name.message}</FieldError> : null}
          </Field>
          <Field data-invalid={Boolean(errors.managingCustodianId) || undefined}>
            <FieldLabel>{tr('Quản lý bởi')} *</FieldLabel>
            <Controller
              control={form.control}
              name="managingCustodianId"
              render={({ field }) => (
                <FilterSelect
                  label={tr('Quản lý bởi')}
                  items={custodianItems}
                  value={field.value}
                  onChange={field.onChange}
                />
              )}
            />
            {errors.managingCustodianId ? <FieldError>{errors.managingCustodianId.message}</FieldError> : null}
          </Field>
          {agent ? null : (
            <fieldset className="flex flex-col gap-4 rounded-lg border p-3">
              <legend className="px-1 text-sm font-medium">{tr('Hợp đồng đại lý')}</legend>
              <p className="text-xs text-muted-foreground">{tr('Bỏ trống nếu chưa có hợp đồng.')}</p>
              <ContractFields
                control={form.control as unknown as Control<ContractFormValues>}
                register={form.register as unknown as UseFormRegister<ContractFormValues>}
                errors={errors}
                required={false}
              />
            </fieldset>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {tr('Hủy')}
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? <Spinner data-icon="inline-start" /> : null}
              {tr('Lưu đại lý')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
