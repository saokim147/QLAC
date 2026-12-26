import { useMemo, useState } from 'react';
import { Download, Plus, Undo2 } from 'lucide-react';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { DetailTableRow } from '@/components/shared/detail-table-row';
import { FilterSelect } from '@/components/shared/filter-select';
import { StatusFooter } from '@/components/shared/status-footer';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useActiveCustodianId, useCanOperateCustody } from '@/hooks/auth';
import { useAllCertificateTemplates } from '@/hooks/catalog';
import { usePendingRecalls, useRecalls } from '@/hooks/custody';
import { CUSTODIANS, getCustodianShortLabel, getPackagingUnitName, getSubordinates } from '@/reference-data';
import type { Recall, RecallStatus } from '@/types/custody';
import { downloadCsv } from '@/utils/csv';
import { todayIsoDate } from '@/utils/date';
import { CreateRecallSheet } from './create-recall-sheet';
import { RecallDecisionDialog } from './recall-decision-dialog';
import {
  getLastReturn,
  getRecallActions,
  getReturnedQuantity,
  isRecallOverdue,
  RECALL_STATUS_LABELS,
  type RecallAction,
} from './recall-helpers';
import { RecallDetailSheet } from './recall-detail-sheet';
import { ReturnRecallSheet } from './return-recall-sheet';
import { useTranslate, type PlainMessageKey } from '@/i18n/translate';

const ACTION_LABELS: Record<RecallAction, PlainMessageKey> = {
  return: 'Trả ấn chỉ',
  confirm: 'Xác nhận nhận',
  'send-back': 'Trả lại phiếu',
  cancel: 'Hủy phiếu',
  reject: 'Từ chối',
};


export function RecallsPage() {
  const tr = useTranslate();
  const statusItems = [
    { value: 'ALL', label: tr('Tất cả trạng thái') },
    ...Object.entries(RECALL_STATUS_LABELS).map(([value, label]) => ({ value, label: tr(label) })),
  ];
  const custodianItems = [
    { value: 'ALL', label: tr('Tất cả đơn vị') },
    ...CUSTODIANS.map((c) => ({ value: String(c.id), label: c.shortLabel })),
  ];
  const activeCustodianId = useActiveCustodianId();
  const canOperateCustody = useCanOperateCustody();
  const [tab, setTab] = useState<'all' | 'pending'>('all');
  const [status, setStatus] = useState('ALL');
  const [subordinate, setSubordinate] = useState('ALL');
  const [detailId, setDetailId] = useState<number | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [step, setStep] = useState<{ recall: Recall; action: RecallAction } | null>(null);

  const pendingQuery = usePendingRecalls(activeCustodianId);
  const listQuery = useRecalls({
    status: status === 'ALL' ? null : (status as RecallStatus),
    subordinateCustodianId: subordinate === 'ALL' ? null : Number(subordinate),
  });
  const templatesQuery = useAllCertificateTemplates();
  const templates = useMemo(() => templatesQuery.data ?? [], [templatesQuery.data]);
  const templateById = useMemo(() => new Map(templates.map((t) => [t.id, t])), [templates]);

  const activeQuery = tab === 'pending' ? pendingQuery : listQuery;
  const recalls = activeQuery.data ?? [];
  const detail = recalls.find((r) => r.id === detailId);
  const loading = activeQuery.isPending || templatesQuery.isPending;
  const canCreate = canOperateCustody && getSubordinates(activeCustodianId).length > 0;
  const today = todayIsoDate();

  const templateCode = (id: number) => templateById.get(id)?.code ?? `#${id}`;
  const unitName = (id: number) => {
    const template = templateById.get(id);
    return template?.certificateDetail?.trackingMode === 'SERIALIZED'
      ? tr('seri')
      : getPackagingUnitName(template?.managementUnitId);
  };

  const handleExportCsv = () =>
    downloadCsv(
      'phieu-thu-hoi-an-chi.csv',
      [
        tr('Mã phiếu'),
        tr('Ngày yêu cầu'),
        tr('Hạn trả'),
        tr('Cấp trên'),
        tr('Cấp dưới'),
        tr('Trạng thái'),
        tr('Lý do thu hồi'),
        tr('Người yêu cầu'),
        tr('Người đóng phiếu'),
        tr('Lý do đóng phiếu'),
        tr('Mã mẫu'),
        tr('Số yêu cầu'),
        tr('Số trả'),
        tr('Đơn vị tính'),
        tr('Dải seri trả'),
        tr('Lý do trả thiếu'),
      ],
      recalls.flatMap((r) =>
        r.lines.map((line) => {
          const returned = getReturnedQuantity(r, line.templateId);
          const attempt = returned == null ? undefined : getLastReturn(r);
          return [
            r.code,
            r.requestedOn,
            r.dueOn,
            getCustodianShortLabel(r.superiorCustodianId),
            getCustodianShortLabel(r.subordinateCustodianId),
            tr(RECALL_STATUS_LABELS[r.status]),
            r.reason,
            r.requestedBy,
            r.closedBy,
            r.closeReason,
            templateCode(line.templateId),
            line.quantity,
            returned,
            unitName(line.templateId),
            attempt?.lines
              .filter((l) => l.templateId === line.templateId && l.serialFrom)
              .map((l) => `${l.serialFrom} → ${l.serialTo}`)
              .join('; '),
            attempt?.shortfallReason,
          ];
        }),
      ),
    );

  const renderGrid = () => {
    if (loading) return <Skeleton className="h-20 w-full" />;
    if (recalls.length === 0) {
      return (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Undo2 />
            </EmptyMedia>
            <EmptyTitle>
              {tab === 'pending' ? tr('Không có phiếu chờ đơn vị bạn xử lý') : tr('Chưa có phiếu thu hồi nào')}
            </EmptyTitle>
            <EmptyDescription>
              {tab === 'pending'
                ? tr('Phiếu cần trả hoặc cần xác nhận nhận lại sẽ hiện ở đây.')
                : tr('Cấp trên lập phiếu để lấy lại ấn chỉ chưa phát hành từ cấp dưới trực tiếp.')}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      );
    }

    return (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{tr('Mã phiếu')}</TableHead>
            <TableHead>{tr('Ngày yêu cầu / Hạn trả')}</TableHead>
            <TableHead>{tr('Cấp dưới → Cấp trên')}</TableHead>
            <TableHead>{tr('Trạng thái')}</TableHead>
            <TableHead>{tr('Người yêu cầu / Đóng')}</TableHead>
            <TableHead className="text-right">{tr('Thao tác')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {recalls.map((recall) => {
            const actions = canOperateCustody ? getRecallActions(recall, activeCustodianId) : [];
            return (
              <DetailTableRow
                key={recall.id}
                data-testid="recall-row"
                onOpenDetail={() => setDetailId(recall.id)}
              >
                <TableCell className="font-mono font-semibold">{recall.code}</TableCell>
                <TableCell>
                  {recall.requestedOn} / {recall.dueOn ?? '—'}
                </TableCell>
                <TableCell className="font-medium">
                  {getCustodianShortLabel(recall.subordinateCustodianId)} →{' '}
                  {getCustodianShortLabel(recall.superiorCustodianId)}
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-1">
                    <StatusBadge status={recall.status}>
                      {tr(RECALL_STATUS_LABELS[recall.status])}
                    </StatusBadge>
                    {isRecallOverdue(recall, today) ? <StatusBadge status="OVERDUE">{tr('Quá hạn')}</StatusBadge> : null}
                  </div>
                </TableCell>
                <TableCell>
                  {recall.requestedBy}
                  {recall.closedBy ? ` / ${recall.closedBy}` : ''}
                </TableCell>
                <TableCell>
                  <div className="flex justify-end gap-1.5">
                    {actions.length === 0 ? <span className="text-xs text-muted-foreground">—</span> : null}
                    {actions.map((action) => (
                      <Button
                        key={action}
                        size="xs"
                        variant={action === 'return' || action === 'confirm' ? 'default' : 'outline'}
                        onClick={() => setStep({ recall, action })}
                      >
                        {tr(ACTION_LABELS[action])}
                      </Button>
                    ))}
                  </div>
                </TableCell>
              </DetailTableRow>
            );
          })}
        </TableBody>
      </Table>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{tr('Thu hồi ấn chỉ')}</h1>
          <p className="text-sm text-muted-foreground">
            {tr('Cấp trên yêu cầu, cấp dưới trực tiếp trả ấn chỉ chưa phát hành, cấp trên xác nhận đã nhận.')}{' '}
            {tr('Nhấp đúp vào một dòng để xem chi tiết.')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canCreate ? (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus data-icon="inline-start" />
              {tr('Lập phiếu thu hồi')}
            </Button>
          ) : null}
          <Button variant="outline" onClick={handleExportCsv}>
            <Download data-icon="inline-start" />
            {tr('Xuất CSV')}
          </Button>
        </div>
      </div>

      <ApiErrorBanner error={activeQuery.error ?? templatesQuery.error} />

      <Tabs value={tab} onValueChange={(v) => setTab(v === 'pending' ? 'pending' : 'all')}>
        <TabsList>
          <TabsTrigger value="all">{tr('Tất cả phiếu thu hồi')}</TabsTrigger>
          <TabsTrigger value="pending">{tr('Chờ đơn vị tôi xử lý')} ({pendingQuery.data.length})</TabsTrigger>
        </TabsList>
      </Tabs>

      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>
            {tab === 'pending' ? tr('Phiếu chờ {custodian} xử lý', {
              custodian: getCustodianShortLabel(activeCustodianId),
            }) : tr('Phiếu thu hồi')}
          </CardTitle>
          {tab === 'all' ? (
            <div className="flex flex-wrap gap-2">
              <FilterSelect label={tr('Lọc đơn vị cấp dưới')} items={custodianItems} value={subordinate} onChange={setSubordinate} />
              <FilterSelect label={tr('Lọc trạng thái thu hồi')} items={statusItems} value={status} onChange={setStatus} />
            </div>
          ) : null}
        </CardHeader>
        <CardContent>
          {renderGrid()}
          <StatusFooter left={tr('{count} phiếu', { count: recalls.length })} />
        </CardContent>
      </Card>

      {detail ? (
        <RecallDetailSheet
          recall={detail}
          templateById={templateById}
          unitName={unitName}
          onClose={() => setDetailId(null)}
        />
      ) : null}
      <CreateRecallSheet open={createOpen} onOpenChange={setCreateOpen} templates={templates} />
      {step?.action === 'return' ? (
        <ReturnRecallSheet recall={step.recall} templates={templates} onClose={() => setStep(null)} />
      ) : step ? (
        <RecallDecisionDialog
          recall={step.recall}
          decision={step.action}
          custodianId={activeCustodianId}
          templates={templates}
          onClose={() => setStep(null)}
        />
      ) : null}
    </div>
  );
}
