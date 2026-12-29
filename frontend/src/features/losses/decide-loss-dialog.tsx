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
import { useDecideLossReport } from '@/hooks/custody';
import { useTranslate } from '@/i18n/translate';
import type { LossDecision, LossReport } from '@/types/custody';

interface DecideLossDialogProps {
  report: LossReport;
  decision: LossDecision;
  custodianId: number;
  onClose: () => void;
}

export function DecideLossDialog({ report, decision, custodianId, onClose }: DecideLossDialogProps) {
  const tr = useTranslate();
  const mutation = useDecideLossReport();
  const [reason, setReason] = useState('');
  const [reasonMissing, setReasonMissing] = useState(false);
  const isRejection = decision === 'reject';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isRejection && reason.trim() === '') {
      setReasonMissing(true);
      return;
    }
    try {
      await mutation.mutateAsync({
        id: report.id,
        decision,
        payload: { actingCustodianId: custodianId, reason: isRejection ? reason.trim() : undefined },
      });
      toast.success(
        isRejection
          ? tr('Đã từ chối phiếu {code}.', { code: report.code })
          : tr('Đã duyệt phiếu {code}.', { code: report.code }),
      );
      onClose();
    } catch {
      return;
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {isRejection
              ? tr('Từ chối phiếu {code}', { code: report.code })
              : tr('Duyệt phiếu {code}', { code: report.code })}
          </DialogTitle>
          <DialogDescription>
            {isRejection ? tr('Tồn kho không đổi.') : tr('Ấn chỉ ra khỏi tồn kho. Không thể hoàn tác.')}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
          <ApiErrorBanner error={mutation.error} />
          {isRejection ? (
            <Field data-invalid={reasonMissing || undefined}>
              <FieldLabel htmlFor="reject-loss-reason">{tr('Lý do')} *</FieldLabel>
              <Input
                id="reject-loss-reason"
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  setReasonMissing(false);
                }}
                aria-invalid={reasonMissing || undefined}
              />
              {reasonMissing ? <FieldError>{tr('Nhập lý do.')}</FieldError> : null}
            </Field>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {tr('Đóng')}
            </Button>
            <Button type="submit" variant={isRejection ? 'destructive' : 'default'} disabled={mutation.isPending}>
              {mutation.isPending ? <Spinner data-icon="inline-start" /> : null}
              {isRejection ? tr('Từ chối') : tr('Duyệt')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
