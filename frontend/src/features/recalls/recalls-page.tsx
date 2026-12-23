import { Fragment, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Download, Plus, Undo2 } from 'lucide-react';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { StatusFooter } from '@/components/shared/status-footer';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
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

const ACTION_LABELS: Record<RecallAction, string> = {
  return: 'Trả ấn chỉ',
  confirm: 'Xác nhận nhận',
  'send-back': 'Trả lại phiếu',
  cancel: 'Hủy phiếu',
  reject: 'Từ chối',
};

const STATUS_ITEMS = [
  { value: 'ALL', label: 'Tất cả trạng thái' },
  ...Object.entries(RECALL_STATUS_LABELS).map(([value, label]) => ({ value, label })),
];
const CUSTODIAN_ITEMS = [
  { value: 'ALL', label: 'Tất cả đơn vị' },
  ...CUSTODIANS.map((c) => ({ value: String(c.id), label: c.shortLabel })),
];

interface FilterSelectProps {
  label: string;
  items: Array<{ value: string; label: string }>;
  value: string;
  onChange: (value: string) => void;
}

function FilterSelect({ label, items, value, onChange }: FilterSelectProps) {
  return (
    <Select items={items} value={value} onValueChange={(v) => onChange(v ?? 'ALL')}>
      <SelectTrigger aria-label={label} className="w-56">
        <SelectValue />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        <SelectGroup>
          {items.map((i) => (
            <SelectItem key={i.value} value={i.value}>
              {i.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

export function RecallsPage() {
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
      ? 'seri'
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
        'Mã phiếu',
        'Ngày yêu cầu',
        'Hạn trả',
        'Cấp trên',
        'Cấp dưới',
        'Trạng thái',
        'Lý do thu hồi',
        'Người yêu cầu',
        'Người đóng phiếu',
        'Lý do đóng phiếu',
        'Mã mẫu',
        'Số yêu cầu',
        'Số trả',
        'Đơn vị tính',
        'Dải seri trả',
        'Lý do trả thiếu',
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
            RECALL_STATUS_LABELS[r.status],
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
            Lý do thu hồi: <strong>{recall.reason}</strong>
            {recall.closeReason ? (
              <>
                {' '}
                · {RECALL_STATUS_LABELS[recall.status]}: <strong>{recall.closeReason}</strong>
              </>
            ) : null}
          </p>
          <ul className="flex flex-col gap-1">
            {recall.lines.map((line) => {
              const returned = getReturnedQuantity(recall, line.templateId);
              return (
                <li key={line.id}>
                  <strong>{templateCode(line.templateId)}</strong>: yêu cầu {formatNumber(line.quantity)}{' '}
                  {unitName(line.templateId)}
                  {returned != null
                    ? `, trả ${formatNumber(returned)}${
                        returned < line.quantity ? `, thiếu ${formatNumber(line.quantity - returned)}` : ''
                      }`
                    : ''}
                </li>
              );
            })}
          </ul>
          {recall.returns.map((attempt, index) => (
            <div key={attempt.id} data-testid="recall-return-attempt" className="border-l-2 pl-3">
              <p>
                Lần trả {index + 1} — {attempt.returnedOn}, {attempt.returnedBy}
                {attempt.scheduleRef ? `, bảng kê ${attempt.scheduleRef}` : ''}
              </p>
              <ul className="font-mono">
                {attempt.lines.map((line) => (
                  <li key={line.id}>
                    {templateCode(line.templateId)}: {formatNumber(line.quantity)}
                    {line.serialFrom ? ` (${line.serialFrom} → ${line.serialTo})` : ''}
                  </li>
                ))}
              </ul>
              {attempt.shortfallReason ? <p>Lý do trả thiếu: {attempt.shortfallReason}</p> : null}
              {attempt.sentBackBy ? (
                <p className="text-destructive">
                  {attempt.sentBackBy} trả lại phiếu: {attempt.sentBackReason}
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
              {tab === 'pending' ? 'Không có phiếu chờ đơn vị bạn xử lý' : 'Chưa có phiếu thu hồi nào'}
            </EmptyTitle>
            <EmptyDescription>
              {tab === 'pending'
                ? 'Phiếu cần trả hoặc cần xác nhận nhận lại sẽ hiện ở đây.'
                : 'Cấp trên lập phiếu để lấy lại ấn chỉ chưa phát hành từ cấp dưới trực tiếp.'}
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
            <TableHead>Mã phiếu</TableHead>
            <TableHead>Ngày yêu cầu / Hạn trả</TableHead>
            <TableHead>Cấp dưới → Cấp trên</TableHead>
            <TableHead>Trạng thái</TableHead>
            <TableHead>Người yêu cầu / Đóng</TableHead>
            <TableHead className="text-right">Thao tác</TableHead>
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
                      aria-label={`Mở rộng phiếu thu hồi ${recall.code}`}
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
                      <Badge variant={recall.status === 'CONFIRMED' ? 'default' : 'secondary'}>
                        {RECALL_STATUS_LABELS[recall.status]}
                      </Badge>
                      {isRecallOverdue(recall, today) ? <Badge variant="destructive">Quá hạn</Badge> : null}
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
                          {ACTION_LABELS[action]}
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
          <h1 className="text-xl font-semibold tracking-tight">Thu hồi ấn chỉ</h1>
          <p className="text-sm text-muted-foreground">
            Cấp trên yêu cầu, cấp dưới trực tiếp trả ấn chỉ chưa phát hành, cấp trên xác nhận đã nhận.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canCreate ? (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus data-icon="inline-start" />
              Lập phiếu thu hồi
            </Button>
          ) : null}
          <Button variant="outline" onClick={handleExportCsv}>
            <Download data-icon="inline-start" />
            Xuất CSV
          </Button>
        </div>
      </div>

      <ApiErrorBanner error={activeQuery.error ?? templatesQuery.error} />

      <Tabs value={tab} onValueChange={(v) => setTab(v === 'pending' ? 'pending' : 'all')}>
        <TabsList>
          <TabsTrigger value="all">Tất cả phiếu thu hồi</TabsTrigger>
          <TabsTrigger value="pending">Chờ đơn vị tôi xử lý ({pendingQuery.data.length})</TabsTrigger>
        </TabsList>
      </Tabs>

      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>
            {tab === 'pending' ? `Phiếu chờ ${getCustodianShortLabel(activeCustodianId)} xử lý` : 'Phiếu thu hồi'}
          </CardTitle>
          {tab === 'all' ? (
            <div className="flex flex-wrap gap-2">
              <FilterSelect label="Lọc đơn vị cấp dưới" items={CUSTODIAN_ITEMS} value={subordinate} onChange={setSubordinate} />
              <FilterSelect label="Lọc trạng thái thu hồi" items={STATUS_ITEMS} value={status} onChange={setStatus} />
            </div>
          ) : null}
        </CardHeader>
        <CardContent>
          {renderGrid()}
          <StatusFooter left={`${recalls.length} phiếu`} />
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
