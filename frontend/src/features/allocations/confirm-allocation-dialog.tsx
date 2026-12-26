import { useEffect, useState, type FormEvent } from 'react';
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
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { useTranslate } from '@/i18n/translate';
import { useActiveUsername } from '@/hooks/auth';
import { useConfirmAllocation } from '@/hooks/custody';
import { ApiClientError } from '@/api/client';
import { getCustodianShortLabel, getPackagingUnitName } from '@/reference-data';
import type { PublicationTemplate } from '@/types/catalog';
import type { Allocation } from '@/types/custody';
import { formatNumber } from '@/utils/format';

interface ConfirmAllocationDialogProps {
  allocation: Allocation | null;
  templates: PublicationTemplate[];
  onOpenChange: (open: boolean) => void;
}

export function ConfirmAllocationDialog({
  allocation,
  templates,
  onOpenChange,
}: ConfirmAllocationDialogProps) {
  const tr = useTranslate();
  const activeUser = useActiveUsername();
  const confirmMutation = useConfirmAllocation();
  const [confirmedBy, setConfirmedBy] = useState(activeUser);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (allocation) {
      setConfirmedBy(activeUser);
      setSubmitError(null);
      setFieldErrors({});
    }
  }, [allocation, activeUser]);

  const templateById = new Map(templates.map((t) => [t.id, t]));

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!allocation) return;

    setSubmitting(true);
    setSubmitError(null);
    setFieldErrors({});

    try {
      await confirmMutation.mutateAsync({
        id: allocation.id,
        payload: {
          confirmedByCustodianId: allocation.toCustodianId,
          confirmedBy,
          expectedAdjustments: allocation.adjustments.length,
        },
      });
      toast.success(tr('Đã xác nhận nhận phiếu cấp phát {code}.', { code: allocation.code }));
      onOpenChange(false);
    } catch (err) {
      setSubmitError(err);
      if (err instanceof ApiClientError) {
        setFieldErrors(err.fieldErrors);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={Boolean(allocation)} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{tr('Xác nhận nhận ấn chỉ')} — {allocation?.code}</DialogTitle>
          <DialogDescription>
            {tr('Chuyển toàn bộ ấn chỉ từ trạng thái đang vận chuyển (IN_TRANSIT) sang tồn kho khả dụng (AVAILABLE) của đơn vị nhận.')}
          </DialogDescription>
        </DialogHeader>

        {allocation ? (
          <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
            <ApiErrorBanner error={submitError} />

            <div className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-3 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">{tr('Đơn vị cấp')}:</span>
                <span className="font-medium">
                  {getCustodianShortLabel(allocation.fromCustodianId)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">{tr('Đơn vị nhận')}:</span>
                <span className="font-medium">
                  {getCustodianShortLabel(allocation.toCustodianId)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">{tr('Ngày cấp')}:</span>
                <span>{allocation.allocatedOn}</span>
              </div>
              {allocation.adjustments.length > 0 ? (
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">{tr('Đã điều chỉnh')}:</span>
                  <span className="text-right">
                    {tr('{count} lần — {reason}', {
                      count: allocation.adjustments.length,
                      reason: allocation.adjustments[allocation.adjustments.length - 1].reason,
                    })}
                  </span>
                </div>
              ) : null}
              <div className="mt-1 flex flex-col gap-1 border-t pt-2">
                <span className="font-medium">{tr('Chi tiết ấn chỉ bàn giao')}:</span>
                {allocation.lines.map((line) => {
                  const tpl = templateById.get(line.templateId);
                  return (
                    <div key={line.id} className="flex flex-wrap justify-between gap-1">
                      <span>
                        {tpl?.code ?? `#${line.templateId}`} · {formatNumber(line.quantity)}{' '}
                        {getPackagingUnitName(line.packagingUnitId)}
                      </span>
                      <span className={line.serialFrom ? 'font-mono' : undefined}>
                        {line.serialFrom && line.serialTo
                          ? `${line.serialFrom} → ${line.serialTo}`
                          : tr('Không seri')}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <FieldGroup>
              <Field data-invalid={Boolean(fieldErrors.confirmedBy) || undefined}>
                <FieldLabel htmlFor="confirm-by-input">{tr('Người xác nhận nhận')} *</FieldLabel>
                <Input
                  id="confirm-by-input"
                  value={confirmedBy}
                  readOnly
                  disabled
                  aria-invalid={Boolean(fieldErrors.confirmedBy) || undefined}
                />
                {fieldErrors.confirmedBy ? (
                  <FieldError>{fieldErrors.confirmedBy}</FieldError>
                ) : null}
              </Field>
            </FieldGroup>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                {tr('Hủy')}
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? <Spinner data-icon="inline-start" /> : null}
                {tr('Xác nhận đã nhận')}
              </Button>
            </DialogFooter>
          </form>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
