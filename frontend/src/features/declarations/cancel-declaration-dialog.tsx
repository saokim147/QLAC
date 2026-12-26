import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { describeAgent } from '@/features/agent-transfers/agent-stock';
import { useCancelTemporaryDeclaration } from '@/hooks/custody';
import { useTranslate } from '@/i18n/translate';
import { getCustodianShortLabel } from '@/reference-data';
import type { TemporaryDeclaration } from '@/types/custody';

interface CancelDeclarationDialogProps {
  declaration: TemporaryDeclaration;
  custodianId: number;
  onClose: () => void;
}

export function CancelDeclarationDialog({ declaration, custodianId, onClose }: CancelDeclarationDialogProps) {
  const tr = useTranslate();
  const mutation = useCancelTemporaryDeclaration();
  const [reason, setReason] = useState('');
  const [reasonMissing, setReasonMissing] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (reason.trim() === '') {
      setReasonMissing(true);
      return;
    }
    try {
      await mutation.mutateAsync({
        id: declaration.id,
        payload: { actingCustodianId: custodianId, reason: reason.trim() },
      });
      toast.success(tr('Đã hủy khai báo #{id}.', { id: declaration.id }));
      onClose();
    } catch {
      return;
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{tr('Hủy khai báo #{id}', { id: declaration.id })}</DialogTitle>
          <DialogDescription>
            {declaration.retailAgent
              ? tr('Ấn chỉ trong khai báo này trở lại số đại lý {agent} đang giữ. Khai báo đã hủy không mở lại được.', {
                  agent: describeAgent(declaration.retailAgent),
                })
              : tr('Ấn chỉ trong khai báo này trở lại tồn kho khả dụng của {holder}. Khai báo đã hủy không mở lại được.', {
              holder: getCustodianShortLabel(declaration.holderCustodianId),
            })}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
          <ApiErrorBanner error={mutation.error} />
          <Field data-invalid={reasonMissing || undefined}>
            <FieldLabel htmlFor="cancel-declaration-reason">{tr('Lý do')} *</FieldLabel>
            <Input
              id="cancel-declaration-reason"
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setReasonMissing(false);
              }}
              aria-invalid={reasonMissing || undefined}
            />
            {reasonMissing ? <FieldError>{tr('Vui lòng nhập lý do.')}</FieldError> : null}
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {tr('Đóng')}
            </Button>
            <Button type="submit" variant="destructive" disabled={mutation.isPending}>
              {mutation.isPending ? <Spinner data-icon="inline-start" /> : null}
              {tr('Hủy khai báo')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
