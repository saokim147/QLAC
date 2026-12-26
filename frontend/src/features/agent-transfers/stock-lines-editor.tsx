import { Plus, Trash2 } from 'lucide-react';
import { Controller, useFieldArray, useFormContext } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { describeSerials } from '@/features/declarations/declaration-helpers';
import { useTranslate } from '@/i18n/translate';
import { getPackagingUnitName, getSerialSchema } from '@/reference-data';
import type { CountableLine } from '@/schema/voucher-lines';
import type { PublicationTemplate } from '@/types/catalog';
import { formatNumber } from '@/utils/format';
import { describeSerialPattern } from '@/utils/serial-range';
import type { FreeStock } from './agent-stock';

interface StockLinesEditorProps {
  title: string;
  emptyText: string;
  templates: PublicationTemplate[];
  stock: FreeStock | null;
}

const EMPTY_LINE: CountableLine = { templateId: '', quantity: '', serialFrom: '', serialTo: '' };

export function StockLinesEditor({ title, emptyText, templates, stock }: StockLinesEditorProps) {
  const tr = useTranslate();
  const { control, register, watch, formState } = useFormContext<{ lines: CountableLine[] }>();
  const { errors } = formState;
  const { fields, append, remove } = useFieldArray({ control, name: 'lines' });
  const lines = watch('lines');
  const templateItems = templates
    .filter((t) => stock?.totals.has(t.id))
    .map((t) => ({ value: String(t.id), label: `${t.code} v${t.version} — ${t.name}` }));

  return (
    <>
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">{title} ({fields.length})</h2>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={templateItems.length === 0}
          onClick={() => append(EMPTY_LINE)}
        >
          <Plus data-icon="inline-start" />
          {tr('Thêm dòng')}
        </Button>
      </div>

      {stock && templateItems.length === 0 ? (
        <p className="text-sm text-muted-foreground">{emptyText}</p>
      ) : null}

      {fields.map((field, index) => {
        const lineErrors = errors.lines?.[index];
        const template = templates.find((t) => String(t.id) === lines[index]?.templateId);
        const serialized = template?.certificateDetail?.trackingMode === 'SERIALIZED';
        const serialSchema = getSerialSchema(template?.certificateDetail?.serialSchemaId);
        const holdings = (stock?.holdings ?? []).filter((h) => h.templateId === template?.id);

        return (
          <div key={field.id} className="flex flex-col gap-3 rounded-lg border bg-card p-3">
            <div className="flex items-start gap-3">
              <Field className="flex-1" data-invalid={Boolean(lineErrors?.templateId) || undefined}>
                <FieldLabel>{tr('Mẫu ấn chỉ')} *</FieldLabel>
                <Controller
                  control={control}
                  name={`lines.${index}.templateId`}
                  render={({ field: lineField }) => (
                    <Select
                      items={templateItems}
                      value={lineField.value}
                      onValueChange={(v) => v && lineField.onChange(v)}
                      disabled={templateItems.length === 0}
                    >
                      <SelectTrigger
                        aria-label={tr('Mẫu ấn chỉ dòng {line}', { line: index + 1 })}
                        className="w-full"
                      >
                        <SelectValue placeholder={tr('Chọn mẫu ấn chỉ')} />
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

            {template && serialized ? (
              <>
                <div className="flex items-start gap-3">
                  <Field data-invalid={Boolean(lineErrors?.serialFrom) || undefined}>
                    <FieldLabel htmlFor={`line-from-${field.id}`}>{tr('Từ seri')} *</FieldLabel>
                    <Input
                      id={`line-from-${field.id}`}
                      aria-label={tr('Từ seri dòng {line}', { line: index + 1 })}
                      placeholder={serialSchema ? describeSerialPattern(serialSchema) : undefined}
                      {...register(`lines.${index}.serialFrom`)}
                      aria-invalid={Boolean(lineErrors?.serialFrom) || undefined}
                    />
                    {lineErrors?.serialFrom ? <FieldError>{lineErrors.serialFrom.message}</FieldError> : null}
                  </Field>
                  <Field>
                    <FieldLabel htmlFor={`line-to-${field.id}`}>{tr('Đến seri')}</FieldLabel>
                    <Input
                      id={`line-to-${field.id}`}
                      aria-label={tr('Đến seri dòng {line}', { line: index + 1 })}
                      placeholder={tr('Để trống nếu chỉ một tờ')}
                      {...register(`lines.${index}.serialTo`)}
                    />
                  </Field>
                </div>
                <p className="text-xs text-muted-foreground">
                  {holdings.length === 0
                    ? tr('Không còn dải seri khả dụng.')
                    : `${tr('Dải khả dụng')}: ${holdings.map(describeSerials).join(', ')}`}
                </p>
              </>
            ) : template ? (
              <Field data-invalid={Boolean(lineErrors?.quantity) || undefined}>
                <FieldLabel htmlFor={`line-qty-${field.id}`}>
                  {tr('Số lượng')} ({getPackagingUnitName(template.managementUnitId)}) *
                </FieldLabel>
                <Input
                  id={`line-qty-${field.id}`}
                  aria-label={tr('Số lượng dòng {line}', { line: index + 1 })}
                  type="number"
                  min={1}
                  {...register(`lines.${index}.quantity`)}
                  aria-invalid={Boolean(lineErrors?.quantity) || undefined}
                />
                <FieldDescription>
                  {tr('Khả dụng: {availableQuantity} {unit}', {
                    availableQuantity: formatNumber(stock?.totals.get(template.id) ?? 0),
                    unit: getPackagingUnitName(template.managementUnitId),
                  })}
                </FieldDescription>
                {lineErrors?.quantity ? <FieldError>{lineErrors.quantity.message}</FieldError> : null}
              </Field>
            ) : null}
          </div>
        );
      })}
    </>
  );
}
