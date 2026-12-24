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
import { useCloseAllocationRequest } from '@/hooks/custody';
import type { AllocationRequest, CloseRequestStep } from '@/types/custody';

const COPY: Record<CloseRequestStep, { title: string; description: string; submit: string; done: string }> = {
  reject: {
    title: 'Từ chối đề nghị',
    description: 'Đơn vị đề nghị sẽ thấy lý do này. Nếu vẫn cần ấn chỉ, họ phải gửi đề nghị mới.',
    submit: 'Từ chối',
    done: 'Đã từ chối đề nghị',
  },
  withdraw: {
    title: 'Rút đề nghị',
    description: 'Đề nghị đã rút không mở lại được.',
    submit: 'Rút đề nghị',
    done: 'Đã rút đề nghị',
  },
};

interface CloseRequestDialogProps {
  request: AllocationRequest;
  step: CloseRequestStep;
  /** The unit taking the step: the superior when rejecting, the requester when withdrawing. */
  custodianId: number;
  onClose: () => void;
}

export function CloseRequestDialog({ request, step, custodianId, onClose }: CloseRequestDialogProps) {
  const mutation = useCloseAllocationRequest();
  const [reason, setReason] = useState('');
  const [reasonMissing, setReasonMissing] = useState(false);
  const copy = COPY[step];

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (reason.trim() === '') {
      setReasonMissing(true);
      return;
    }
    try {
      await mutation.mutateAsync({
        id: request.id,
        step,
        payload: { actingCustodianId: custodianId, reason: reason.trim() },
      });
      toast.success(`${copy.done} ${request.code}.`);
      onClose();
    } catch {
      // Shown through mutation.error below.
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {copy.title} — {request.code}
          </DialogTitle>
          <DialogDescription>{copy.description}</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
          <ApiErrorBanner error={mutation.error} />
          <Field data-invalid={reasonMissing || undefined}>
            <FieldLabel htmlFor="close-request-reason">Lý do *</FieldLabel>
            <Input
              id="close-request-reason"
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setReasonMissing(false);
              }}
              aria-invalid={reasonMissing || undefined}
            />
            {reasonMissing ? <FieldError>Vui lòng nhập lý do.</FieldError> : null}
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Đóng
            </Button>
            <Button type="submit" variant="destructive" disabled={mutation.isPending}>
              {mutation.isPending ? <Spinner data-icon="inline-start" /> : null}
              {copy.submit}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
