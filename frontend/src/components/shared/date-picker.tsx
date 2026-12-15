import { useState, type ComponentProps } from 'react';
import { format } from 'date-fns';
import { vi } from 'date-fns/locale';
import { ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { parseIsoDate, toIsoDate } from '@/lib/reference-data';
import { cn } from '@/lib/utils';

type DatePickerProps = Omit<ComponentProps<typeof Button>, 'value' | 'onChange'> & {
  /** ISO date (`YYYY-MM-DD`), or an empty string when unset. */
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
};

export function DatePicker({
  value,
  onValueChange,
  placeholder = 'Chọn ngày',
  ...props
}: DatePickerProps) {
  const [open, setOpen] = useState(false);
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
        {date ? format(date, 'P', { locale: vi }) : <span>{placeholder}</span>}
        <ChevronDown data-icon="inline-end" />
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          // Vietnamese weekday labels ("Th 2") overflow the default 7-unit cells.
          className="[--cell-size:--spacing(8)]"
          mode="single"
          locale={vi}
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
