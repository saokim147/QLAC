import { Fragment, useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ChevronDown, ChevronRight, ClipboardList, Plus } from 'lucide-react';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { FilterSelect } from '@/components/shared/filter-select';
import { StatusBadge } from '@/components/shared/status-badge';
import { StatusFooter } from '@/components/shared/status-footer';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AgentCodeHint } from '@/features/agents/agent-code-hint';
import { CreateAllocationSheet } from '@/features/allocations/create-allocation-sheet';
import { useActiveCustodianId, useCan, useCounterpartCustodians } from '@/hooks/auth';
import { useAllCertificateTemplates } from '@/hooks/catalog';
import { useAllocationRequests, usePendingRequests } from '@/hooks/custody';
import { CUSTODIANS, getCustodianShortLabel, getPackagingUnitName } from '@/reference-data';
import type { AllocationRequest, AllocationRequestStatus } from '@/types/custody';
import { formatNumber } from '@/utils/format';
import { CloseRequestDialog } from './close-request-dialog';
import {
  getAllocatedQuantity,
  getRequestActions,
  REQUEST_STATUS_LABELS,
  type RequestAction,
} from './request-helpers';
import { SubmitRequestSheet } from './submit-request-sheet';
import { useTranslate, type PlainMessageKey } from '@/i18n/translate';

const ACTION_LABELS: Record<RequestAction, PlainMessageKey> = {
  allocate: 'Cấp phát',
  reject: 'Từ chối',
  withdraw: 'Rút đề nghị',
};

export function RequestsPage() {
  const tr = useTranslate();
  const counterparts = useCounterpartCustodians();
  const statusItems = [
    { value: 'ALL', label: tr('Tất cả trạng thái') },
    ...Object.entries(REQUEST_STATUS_LABELS).map(([value, label]) => ({ value, label: tr(label) })),
  ];
  const custodianItems = [
    { value: 'ALL', label: tr('Tất cả đơn vị') },
    ...counterparts.filter((c) => c.parentId !== null).map((c) => ({ value: String(c.id), label: c.shortLabel })),
  ];
  const activeCustodianId = useActiveCustodianId();
  const mayRequest = useCan('stock.request');
  const mayAllocate = useCan('stock.allocate');
  const [tab, setTab] = useState<'all' | 'pending'>('all');
  const [status, setStatus] = useState('ALL');
  const [requester, setRequester] = useState('ALL');
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [submitOpen, setSubmitOpen] = useState(false);
  const [step, setStep] = useState<{ request: AllocationRequest; action: RequestAction } | null>(null);

  const pendingQuery = usePendingRequests(activeCustodianId);
  const listQuery = useAllocationRequests({
    status: status === 'ALL' ? null : (status as AllocationRequestStatus),
    requestingCustodianId: requester === 'ALL' ? null : Number(requester),
  });
  const templatesQuery = useAllCertificateTemplates();
  const templates = useMemo(() => templatesQuery.data ?? [], [templatesQuery.data]);
  const templateById = useMemo(() => new Map(templates.map((t) => [t.id, t])), [templates]);

  const activeQuery = tab === 'pending' ? pendingQuery : listQuery;
  const requests = activeQuery.data ?? [];
  const superiorId = CUSTODIANS.find((c) => c.id === activeCustodianId)?.parentId ?? null;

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

  const renderDetail = (request: AllocationRequest) => (
    <TableRow data-testid="request-detail-row" className="bg-muted/30 hover:bg-muted/30">
      <TableCell />
      <TableCell colSpan={7} className="text-xs whitespace-normal">
        <div className="flex flex-col gap-2 py-1">
          {request.note ? <p>{tr('Ghi chú')}: {request.note}</p> : null}
          {request.closeReason ? (
            <p>
              {tr(REQUEST_STATUS_LABELS[request.status])}: <strong>{request.closeReason}</strong>
            </p>
          ) : null}
          {request.allocation ? (
            <p>
              {tr('Phiếu cấp phát')}: <strong className="font-mono">{request.allocation.code}</strong>
            </p>
          ) : null}
          <ul className="flex flex-col gap-1">
            {request.lines.map((line) => {
              const allocated = getAllocatedQuantity(request, line.templateId);
              return (
                <li key={line.id}>
                  <strong>{templateById.get(line.templateId)?.code ?? `#${line.templateId}`}</strong>: {tr('đề nghị')}{' '}
                  {formatNumber(line.quantity)} {unitName(line.templateId)}
                  {allocated !== null ? tr(', cấp {allocated}', { allocated: formatNumber(allocated) }) : ''}
                </li>
              );
            })}
          </ul>
          {request.receivingAgentCode ? <AgentCodeHint code={request.receivingAgentCode} /> : null}
          <Link
            to="/usage-report"
            search={{ custodianId: request.requestingCustodianId }}
            className="w-fit font-medium text-primary underline underline-offset-4"
          >
            {tr('Xem tình hình sử dụng của {custodian}', {
              custodian: getCustodianShortLabel(request.requestingCustodianId),
            })}
          </Link>
        </div>
      </TableCell>
    </TableRow>
  );

  const renderGrid = () => {
    if (activeQuery.isPending || templatesQuery.isPending) return <Skeleton className="h-20 w-full" />;
    if (requests.length === 0) {
      return (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ClipboardList />
            </EmptyMedia>
            <EmptyTitle>
              {tab === 'pending' ? tr('Không có đề nghị nào chờ đơn vị bạn duyệt') : tr('Chưa có đề nghị cấp nào')}
            </EmptyTitle>
            <EmptyDescription>
              {tab === 'pending'
                ? tr('Đề nghị từ cấp dưới trực tiếp sẽ hiện ở đây.')
                : tr('Cấp dưới gửi đề nghị khi cần thêm ấn chỉ từ cấp trên trực tiếp.')}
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
            <TableHead>{tr('Mã đề nghị')}</TableHead>
            <TableHead>{tr('Ngày đề nghị')}</TableHead>
            <TableHead>{tr('Đơn vị đề nghị → Cấp trên')}</TableHead>
            <TableHead>{tr('Đại lý')}</TableHead>
            <TableHead>{tr('Trạng thái')}</TableHead>
            <TableHead>{tr('Người đề nghị / Xử lý')}</TableHead>
            <TableHead className="text-right">{tr('Thao tác')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {requests.map((request) => {
            const isOpen = expanded.has(request.id);
            const actions = getRequestActions(request, activeCustodianId).filter((action) =>
              action === 'withdraw' ? mayRequest : mayAllocate,
            );
            return (
              <Fragment key={request.id}>
                <TableRow data-testid="request-row">
                  <TableCell>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={tr('Mở rộng đề nghị {code}', { code: request.code })}
                      aria-expanded={isOpen}
                      onClick={() => toggle(request.id)}
                    >
                      {isOpen ? <ChevronDown /> : <ChevronRight />}
                    </Button>
                  </TableCell>
                  <TableCell className="font-mono text-xs font-semibold">{request.code}</TableCell>
                  <TableCell className="text-xs">{request.requestedOn}</TableCell>
                  <TableCell className="text-xs font-medium">
                    {getCustodianShortLabel(request.requestingCustodianId)} →{' '}
                    {getCustodianShortLabel(request.superiorCustodianId)}
                  </TableCell>
                  <TableCell className="text-xs">{request.receivingAgentCode ?? '—'}</TableCell>
                  <TableCell>
                    <StatusBadge status={request.status}>{tr(REQUEST_STATUS_LABELS[request.status])}</StatusBadge>
                  </TableCell>
                  <TableCell className="text-xs">
                    {request.requestedBy}
                    {request.closedBy ? ` / ${request.closedBy}` : ''}
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1.5">
                      {actions.length === 0 ? <span className="text-xs text-muted-foreground">—</span> : null}
                      {actions.map((action) => (
                        <Button
                          key={action}
                          size="xs"
                          variant={action === 'allocate' ? 'default' : 'outline'}
                          onClick={() => setStep({ request, action })}
                        >
                          {tr(ACTION_LABELS[action])}
                        </Button>
                      ))}
                    </div>
                  </TableCell>
                </TableRow>
                {isOpen ? renderDetail(request) : null}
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
        <h1 className="text-xl font-semibold tracking-tight">
          {superiorId === null ? tr('Duyệt đề nghị cấp') : tr('Đề nghị cấp ấn chỉ')}
        </h1>
        {mayRequest && superiorId !== null ? (
          <Button onClick={() => setSubmitOpen(true)}>
            <Plus data-icon="inline-start" />
            {tr('Lập đề nghị')}
          </Button>
        ) : null}
      </div>

      <ApiErrorBanner error={activeQuery.error ?? templatesQuery.error} />

      <Tabs value={tab} onValueChange={(v) => setTab(v === 'pending' ? 'pending' : 'all')}>
        <TabsList>
          <TabsTrigger value="all">{tr('Tất cả đề nghị')}</TabsTrigger>
          <TabsTrigger value="pending">{tr('Chờ đơn vị tôi duyệt')} ({pendingQuery.data?.length ?? 0})</TabsTrigger>
        </TabsList>
      </Tabs>

      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>
            {tab === 'pending' ? tr('Đề nghị chờ {custodian} duyệt', {
              custodian: getCustodianShortLabel(activeCustodianId),
            }) : tr('Đề nghị cấp')}
          </CardTitle>
          {tab === 'all' ? (
            <div className="flex flex-wrap gap-2">
              <FilterSelect label={tr('Lọc đơn vị đề nghị')} items={custodianItems} value={requester} onChange={setRequester} />
              <FilterSelect label={tr('Lọc trạng thái đề nghị')} items={statusItems} value={status} onChange={setStatus} />
            </div>
          ) : null}
        </CardHeader>
        <CardContent>
          {renderGrid()}
          <StatusFooter left={tr('{count} đề nghị', { count: requests.length })} />
        </CardContent>
      </Card>

      {superiorId !== null ? (
        <SubmitRequestSheet
          open={submitOpen}
          onOpenChange={setSubmitOpen}
          custodianId={activeCustodianId}
          superiorId={superiorId}
          templates={templates}
        />
      ) : null}
      {step?.action === 'reject' || step?.action === 'withdraw' ? (
        <CloseRequestDialog
          request={step.request}
          step={step.action}
          custodianId={activeCustodianId}
          onClose={() => setStep(null)}
        />
      ) : null}
      <CreateAllocationSheet
        open={step?.action === 'allocate'}
        onOpenChange={(o) => !o && setStep(null)}
        templates={templates}
        prefill={null}
        adjusting={null}
        answering={step?.action === 'allocate' ? step.request : null}
      />
    </div>
  );
}
