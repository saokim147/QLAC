import { useState, type ComponentProps } from 'react';
import { format } from 'date-fns';
import { enGB, vi, type Locale } from 'date-fns/locale';
import { ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useTranslate } from '@/i18n/translate';
import { parseIsoDate, toIsoDate } from '@/utils/date';
import { cn } from '@/utils/cn';
import { useLanguageStore, type Language } from '@/stores/language-store';

type DatePickerProps = Omit<ComponentProps<typeof Button>, 'value' | 'onChange'> & {
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
};

const DATE_LOCALES: Record<Language, Locale> = { vi, en: enGB };

export function DatePicker({
  value,
  onValueChange,
  placeholder,
  ...props
}: DatePickerProps) {
  const tr = useTranslate();
  const [open, setOpen] = useState(false);
  const locale = DATE_LOCALES[useLanguageStore((s) => s.language)];
  const date = parseIsoDate(value);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        {...props}
        render={
          <Button
            variant="outline"
            data-empty={!date}
            className={cn(
              'w-full justify-start font-normal data-[empty=true]:text-muted-foreground',
            )}
          />
        }
      >
        {date ? format(date, 'P', { locale }) : <span>{placeholder ?? tr('Chọn ngày')}</span>}
        <ChevronDown data-icon="inline-end" />
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          className="[--cell-size:--spacing(8)]"
          mode="single"
          locale={locale}
          selected={date}
          defaultMonth={date}
          onSelect={(selected) => {
            if (selected) onValueChange(toIsoDate(selected));
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
