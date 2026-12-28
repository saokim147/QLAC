import { z } from 'zod';
import { messageKey } from '@/i18n/translate';
import type { AgencyContract } from '@/types/custody';
import { idValue, isoDateText, requiredText } from './form-field';

const contractFields = {
  contractNumber: requiredText('Nhập số hợp đồng.'),
  startsOn: isoDateText('Chọn ngày bắt đầu hiệu lực.'),
  endsOn: z.string(),
};

const endsAfterStart = (values: { startsOn: string; endsOn: string }) =>
  values.endsOn === '' || values.endsOn >= values.startsOn;

const endsBeforeStartIssue = {
  path: ['endsOn'],
  message: messageKey('Ngày kết thúc không được trước ngày bắt đầu.'),
};

export const contractFormSchema = z.object(contractFields).refine(endsAfterStart, endsBeforeStartIssue);

export type ContractFormValues = z.infer<typeof contractFormSchema>;

const agentFields = {
  code: requiredText('Nhập mã đại lý.'),
  name: requiredText('Nhập tên đại lý.'),
  managingCustodianId: idValue('Chọn đơn vị quản lý đại lý.'),
};

export const agentFormSchema = z
  .object({ ...agentFields, contractNumber: z.string().trim(), startsOn: z.string(), endsOn: z.string() })
  .superRefine((values, ctx) => {
    if (values.contractNumber === '' && values.startsOn === '' && values.endsOn === '') return;
    const contract = contractFormSchema.safeParse(values);
    contract.error?.issues.forEach((issue) => ctx.addIssue(issue));
  });

export type AgentFormValues = z.infer<typeof agentFormSchema>;

export const toContractPayload = (values: ContractFormValues) => ({
  contractNumber: values.contractNumber,
  startsOn: values.startsOn,
  endsOn: values.endsOn || null,
});

export const buildTerminationFormSchema = (contract: Pick<AgencyContract, 'startsOn' | 'endsOn'>) =>
  z.object({
    terminatedOn: isoDateText('Chọn ngày chấm dứt.').refine(
      (day) => day >= contract.startsOn && (contract.endsOn === null || day <= contract.endsOn),
      { message: messageKey('Ngày chấm dứt phải nằm trong thời hạn hợp đồng.') },
    ),
    reason: requiredText('Nhập lý do.'),
  });

export type TerminationFormValues = z.infer<ReturnType<typeof buildTerminationFormSchema>>;
