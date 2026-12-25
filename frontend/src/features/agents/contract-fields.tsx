import { Controller, type Control, type FieldErrors, type UseFormRegister } from 'react-hook-form';
import { DatePicker } from '@/components/shared/date-picker';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useTranslate } from '@/i18n/translate';
import type { ContractFormValues } from '@/schema/agentFormSchema';

interface ContractFieldsProps {
  control: Control<ContractFormValues>;
  register: UseFormRegister<ContractFormValues>;
  errors: FieldErrors<ContractFormValues>;
  required: boolean;
}

export function ContractFields({ control, register, errors, required }: ContractFieldsProps) {
  const tr = useTranslate();
  const mark = required ? ' *' : '';

  return (
    <>
      <Field data-invalid={Boolean(errors.contractNumber) || undefined}>
        <FieldLabel htmlFor="contract-number">
          {tr('Số hợp đồng')}
          {mark}
        </FieldLabel>
        <Input
          id="contract-number"
          {...register('contractNumber')}
          aria-invalid={Boolean(errors.contractNumber) || undefined}
        />
        {errors.contractNumber ? <FieldError>{errors.contractNumber.message}</FieldError> : null}
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field data-invalid={Boolean(errors.startsOn) || undefined}>
          <FieldLabel htmlFor="contract-starts-on">
            {tr('Hiệu lực từ')}
            {mark}
          </FieldLabel>
          <Controller
            control={control}
            name="startsOn"
            render={({ field }) => (
              <DatePicker id="contract-starts-on" value={field.value} onValueChange={field.onChange} />
            )}
          />
          {errors.startsOn ? <FieldError>{errors.startsOn.message}</FieldError> : null}
        </Field>
        <Field data-invalid={Boolean(errors.endsOn) || undefined}>
          <FieldLabel htmlFor="contract-ends-on">{tr('Hiệu lực đến')}</FieldLabel>
          <Controller
            control={control}
            name="endsOn"
            render={({ field }) => (
              <>
                <DatePicker
                  id="contract-ends-on"
                  placeholder={tr('không thời hạn')}
                  value={field.value}
                  onValueChange={field.onChange}
                />
                {field.value ? (
                  <Button type="button" size="xs" variant="ghost" onClick={() => field.onChange('')}>
                    {tr('Bỏ ngày kết thúc')}
                  </Button>
                ) : null}
              </>
            )}
          />
          {errors.endsOn ? <FieldError>{errors.endsOn.message}</FieldError> : null}
        </Field>
      </div>
    </>
  );
}
