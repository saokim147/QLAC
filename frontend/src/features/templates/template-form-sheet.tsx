import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { useTranslate } from '@/i18n/translate';
import type { PublicationTemplate } from '@/types/catalog';
import { TemplateForm, type TemplateFormProps } from './template-form';

interface TemplateFormSheetProps extends Omit<TemplateFormProps, 'editingTemplate' | 'onClose'> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingTemplate: PublicationTemplate | null;
}

export function TemplateFormSheet({ open, onOpenChange, editingTemplate, ...form }: TemplateFormSheetProps) {
  const tr = useTranslate();

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col overflow-y-auto data-[side=right]:sm:max-w-2xl">
        {editingTemplate ? (
          <>
            <SheetHeader>
              <SheetTitle>
                {form.readOnly || editingTemplate.status === 'RETIRED'
                  ? tr('Mẫu ấn chỉ #{id}', { id: editingTemplate.id })
                  : tr('Sửa mẫu ấn chỉ #{id}', { id: editingTemplate.id })}
              </SheetTitle>
              {editingTemplate.status === 'RETIRED' ? (
                <SheetDescription>{tr('Đã ngưng sử dụng, chỉ xem.')}</SheetDescription>
              ) : null}
            </SheetHeader>
            <TemplateForm
              key={editingTemplate.id}
              {...form}
              editingTemplate={editingTemplate}
              onClose={() => onOpenChange(false)}
              className="px-4 pb-4"
            />
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
