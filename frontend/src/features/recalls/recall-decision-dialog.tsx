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
import { useDecideRecall } from '@/hooks/custody';
import type { PublicationTemplate } from '@/types/catalog';
import type { Recall, RecallDecision } from '@/types/custody';
import { formatNumber } from '@/utils/format';
import { getLastReturn } from './recall-helpers';
import { useTranslate, type PlainMessageKey } from '@/i18n/translate';

type DialogCopy = Record<'title' | 'description' | 'submit' | 'done', PlainMessageKey>;

const COPY: Record<RecallDecision, DialogCopy> = {
  confirm: {
    title: 'Xác nhận nhận lại ấn chỉ',
    description: 'Toàn bộ ấn chỉ trong lần trả này sẽ vào tồn kho khả dụng của đơn vị bạn và phiếu được đóng.',
    submit: 'Xác nhận đã nhận',
    done: 'Đã nhận lại ấn chỉ theo phiếu',
  },
  'send-back': {
    title: 'Trả lại phiếu',
    description: 'Dùng khi ấn chỉ nhận được không khớp bảng kê. Tồn kho về lại cấp dưới để họ nhập lại.',
    submit: 'Trả lại phiếu',
    done: 'Đã trả lại phiếu',
  },
  cancel: {
    title: 'Hủy phiếu thu hồi',
    description: 'Phiếu đã hủy không mở lại được.',
    submit: 'Hủy phiếu',
    done: 'Đã hủy phiếu',
  },
  reject: {
    title: 'Từ chối thu hồi',
    description: 'Phiếu bị từ chối không mở lại được. Cấp trên phải lập phiếu mới nếu vẫn cần thu hồi.',
    submit: 'Từ chối',
    done: 'Đã từ chối phiếu',
  },
};

interface RecallDecisionDialogProps {
  recall: Recall;
  decision: RecallDecision;
  custodianId: number;
  templates: PublicationTemplate[];
  onClose: () => void;
}

export function RecallDecisionDialog({
  recall,
  decision,
  custodianId,
  templates,
  onClose,
}: RecallDecisionDialogProps) {
  const tr = useTranslate();
  const mutation = useDecideRecall();
  const [reason, setReason] = useState('');
  const [reasonMissing, setReasonMissing] = useState(false);
  const copy = COPY[decision];
  const needsReason = decision !== 'confirm';
  const attempt = recall.status === 'RETURNED' ? getLastReturn(recall) : undefined;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (needsReason && reason.trim() === '') {
      setReasonMissing(true);
      return;
    }
    try {
      await mutation.mutateAsync({
        id: recall.id,
        decision,
        payload: { actingCustodianId: custodianId, ...(needsReason ? { reason: reason.trim() } : {}) },
      });
      toast.success(`${tr(copy.done)} ${recall.code}.`);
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
            {tr(copy.title)} — {recall.code}
          </DialogTitle>
          <DialogDescription>{tr(copy.description)}</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
          <ApiErrorBanner error={mutation.error} />

          {attempt ? (
            <ul className="flex flex-col gap-1 rounded-lg border bg-muted/40 p-3 text-xs">
              {attempt.lines.map((line) => (
                <li key={line.id} className="flex flex-wrap justify-between gap-2">
                  <span className="font-medium">
                    {templates.find((t) => t.id === line.templateId)?.code ?? `#${line.templateId}`}:{' '}
                    {formatNumber(line.quantity)}
                  </span>
                  <span className={line.serialFrom ? 'font-mono' : undefined}>
                    {line.serialFrom ? `${line.serialFrom} → ${line.serialTo}` : tr('Không seri')}
                  </span>
                </li>
              ))}
              {attempt.shortfallReason ? <li>{tr('Lý do trả thiếu')}: {attempt.shortfallReason}</li> : null}
            </ul>
          ) : null}

          {needsReason ? (
            <Field data-invalid={reasonMissing || undefined}>
              <FieldLabel htmlFor="recall-decision-reason">{tr('Lý do')} *</FieldLabel>
              <Input
                id="recall-decision-reason"
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  setReasonMissing(false);
                }}
                aria-invalid={reasonMissing || undefined}
              />
              {reasonMissing ? <FieldError>{tr('Vui lòng nhập lý do.')}</FieldError> : null}
            </Field>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {tr('Đóng')}
            </Button>
            <Button
              type="submit"
              variant={decision === 'confirm' ? 'default' : 'destructive'}
              disabled={mutation.isPending}
            >
              {mutation.isPending ? <Spinner data-icon="inline-start" /> : null}
              {tr(copy.submit)}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
