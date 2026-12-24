import { Fragment, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Download, Plus, Undo2 } from 'lucide-react';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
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
import { formatNumber } from '@/utils/format';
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
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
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

  const toggle = (id: number) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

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

  const renderDetail = (recall: Recall) => (
    <TableRow data-testid="recall-detail-row" className="bg-muted/30 hover:bg-muted/30">
      <TableCell />
      <TableCell colSpan={6} className="text-xs whitespace-normal">
        <div className="flex flex-col gap-3 py-1">
          <p>
            {tr('Lý do thu hồi')}: <strong>{recall.reason}</strong>
            {recall.closeReason ? (
              <>
                {' '}
                · {tr(RECALL_STATUS_LABELS[recall.status])}: <strong>{recall.closeReason}</strong>
              </>
            ) : null}
          </p>
          <ul className="flex flex-col gap-1">
            {recall.lines.map((line) => {
              const returned = getReturnedQuantity(recall, line.templateId);
              return (
                <li key={line.id}>
                  <strong>{templateCode(line.templateId)}</strong>: {tr('yêu cầu')} {formatNumber(line.quantity)}{' '}
                  {unitName(line.templateId)}
                  {returned != null ? tr(', trả {returned}', { returned: formatNumber(returned) }) : ''}
                  {returned != null && returned < line.quantity
                    ? tr(', thiếu {missing}', { missing: formatNumber(line.quantity - returned) })
                    : ''}
                </li>
              );
            })}
          </ul>
          {recall.returns.map((attempt, index) => (
            <div key={attempt.id} data-testid="recall-return-attempt" className="border-l-2 pl-3">
              <p>
                {tr('Lần trả')} {index + 1} — {attempt.returnedOn}, {attempt.returnedBy}
                {attempt.scheduleRef ? tr(', bảng kê {scheduleRef}', { scheduleRef: attempt.scheduleRef }) : ''}
              </p>
              <ul className="font-mono">
                {attempt.lines.map((line) => (
                  <li key={line.id}>
                    {templateCode(line.templateId)}: {formatNumber(line.quantity)}
                    {line.serialFrom ? ` (${line.serialFrom} → ${line.serialTo})` : ''}
                  </li>
                ))}
              </ul>
              {attempt.shortfallReason ? <p>{tr('Lý do trả thiếu')}: {attempt.shortfallReason}</p> : null}
              {attempt.sentBackBy ? (
                <p className="text-destructive">
                  {tr('{sentBackBy} trả lại phiếu: {sentBackReason}', {
                    sentBackBy: attempt.sentBackBy,
                    sentBackReason: attempt.sentBackReason ?? '—',
                  })}
                </p>
              ) : null}
            </div>
          ))}
        </div>
      </TableCell>
    </TableRow>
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
            <TableHead className="w-10" />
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
            const isOpen = expanded.has(recall.id);
            const actions = canOperateCustody ? getRecallActions(recall, activeCustodianId) : [];
            return (
              <Fragment key={recall.id}>
                <TableRow data-testid="recall-row">
                  <TableCell>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={tr('Mở rộng phiếu thu hồi {code}', { code: recall.code })}
                      aria-expanded={isOpen}
                      onClick={() => toggle(recall.id)}
                    >
                      {isOpen ? <ChevronDown /> : <ChevronRight />}
                    </Button>
                  </TableCell>
                  <TableCell className="font-mono text-xs font-semibold">{recall.code}</TableCell>
                  <TableCell className="text-xs">
                    {recall.requestedOn} / {recall.dueOn ?? '—'}
                  </TableCell>
                  <TableCell className="text-xs font-medium">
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
                  <TableCell className="text-xs">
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
                </TableRow>
                {isOpen ? renderDetail(recall) : null}
              </Fragment>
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
            {tr('Cấp trên yêu cầu, cấp dưới trực tiếp trả ấn chỉ chưa phát hành, cấp trên xác nhận đã nhận.')}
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
