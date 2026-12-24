import { Fragment, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  Pencil,
  Plus,
  RotateCcw,
} from 'lucide-react';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { DatePicker } from '@/components/shared/date-picker';
import { StatusFooter } from '@/components/shared/status-footer';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useTranslate } from '@/i18n/translate';
import { useActiveCustodianId, useCanOperateCustody } from '@/hooks/auth';
import { useAllCertificateTemplates } from '@/hooks/catalog';
import { useAllocations, usePendingAllocationCount } from '@/hooks/custody';
import { useWorkspaceStore, type AllocateDraftPrefill } from '@/stores/workspace-store';
import { CUSTODIANS, getCustodianShortLabel, getPackagingUnitName, getSubordinates } from '@/reference-data';
import type {
  Allocation,
  AllocationLine,
  AllocationStatus,
  AllocationQueryFilter,
} from '@/types/custody';
import { downloadCsv } from '@/utils/csv';
import { formatDateTime, formatNumber } from '@/utils/format';
import { ConfirmAllocationDialog } from './confirm-allocation-dialog';
import { CreateAllocationSheet } from './create-allocation-sheet';

interface AllocationTemplateRollup {
  templateId: number;
  lines: AllocationLine[];
  totalQuantity: number;
  totalSerialCount: number | null;
}

function groupAllocationLines(lines: AllocationLine[]): AllocationTemplateRollup[] {
  const byTemplate = new Map<number, AllocationLine[]>();
  for (const line of lines) {
    const bucket = byTemplate.get(line.templateId);
    if (bucket) bucket.push(line);
    else byTemplate.set(line.templateId, [line]);
  }
  return Array.from(byTemplate.entries()).map(([templateId, groupLines]) => {
    const totalQuantity = groupLines.reduce((sum, l) => sum + l.quantity, 0);
    const hasSerials = groupLines.some((l) => l.serialCount != null);
    const totalSerialCount = hasSerials
      ? groupLines.reduce((sum, l) => sum + (l.serialCount ?? 0), 0)
      : null;
    return { templateId, lines: groupLines, totalQuantity, totalSerialCount };
  });
}

export function AllocationsPage() {
  const tr = useTranslate();
  const activeCustodianId = useActiveCustodianId();
  const canOperateCustody = useCanOperateCustody();
  const allocatePrefill = useWorkspaceStore((s) => s.allocatePrefill);
  const consumeAllocatePrefill = useWorkspaceStore((s) => s.consumeAllocatePrefill);

  const { data: pendingCount } = usePendingAllocationCount(activeCustodianId);
  const pendingConfirmCount = pendingCount ?? 0;

  const canCreate = canOperateCustody && getSubordinates(activeCustodianId).length > 0;

  const [modeTab, setModeTab] = useState<'all' | 'pending'>('all');

  const [fromFilter, setFromFilter] = useState('ALL');
  const [toFilter, setToFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | AllocationStatus>('ALL');
  const [agentFilter, setAgentFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [expandedAllocs, setExpandedAllocs] = useState<Set<number>>(new Set());
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());

  const [createOpen, setCreateOpen] = useState(false);
  const [activePrefill, setActivePrefill] = useState<AllocateDraftPrefill | null>(null);
  const [adjustTarget, setAdjustTarget] = useState<Allocation | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<Allocation | null>(null);

  const allocationFilter = useMemo<AllocationQueryFilter>(
    () =>
      modeTab === 'pending'
        ? {
            fromCustodianId: null,
            toCustodianId: activeCustodianId,
            status: 'PENDING_CONFIRMATION',
          }
        : {
            fromCustodianId: fromFilter !== 'ALL' ? Number(fromFilter) : null,
            toCustodianId: toFilter !== 'ALL' ? Number(toFilter) : null,
            status: statusFilter !== 'ALL' ? statusFilter : null,
          },
    [modeTab, activeCustodianId, fromFilter, toFilter, statusFilter],
  );

  const allocationsQuery = useAllocations(allocationFilter);
  const templatesQuery = useAllCertificateTemplates();
  const allocations = useMemo(() => allocationsQuery.data ?? [], [allocationsQuery.data]);
  const templates = useMemo(() => templatesQuery.data ?? [], [templatesQuery.data]);
  const loading = allocationsQuery.isPending || templatesQuery.isPending;
  const loadError = allocationsQuery.error ?? templatesQuery.error;

  useEffect(() => {
    if (allocatePrefill && templates.length > 0) {
      const draft = consumeAllocatePrefill();
      if (draft) {
        setActivePrefill(draft);
        setCreateOpen(true);
      }
    }
  }, [allocatePrefill, templates.length, consumeAllocatePrefill]);

  const templateById = useMemo(() => new Map(templates.map((t) => [t.id, t])), [templates]);

  const visibleAllocations = useMemo(() => {
    if (modeTab === 'pending') return allocations;
    const agent = agentFilter.trim().toLowerCase();
    return allocations.filter((a) => {
      if (agent && !(a.receivingAgentCode ?? '').toLowerCase().includes(agent)) return false;
      if (dateFrom && a.allocatedOn < dateFrom) return false;
      if (dateTo && a.allocatedOn > dateTo) return false;
      return true;
    });
  }, [allocations, modeTab, agentFilter, dateFrom, dateTo]);

  const toggleAlloc = (id: number) => {
    setExpandedAllocs((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleGroup = (key: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleResetFilters = () => {
    setFromFilter('ALL');
    setToFilter('ALL');
    setStatusFilter('ALL');
    setAgentFilter('');
    setDateFrom('');
    setDateTo('');
  };

  const handleExportCsv = () => {
    const rows: Array<Array<string | number | null>> = [];
    for (const a of visibleAllocations) {
      for (const l of a.lines) {
        const tpl = templateById.get(l.templateId);
        rows.push([
          a.code,
          a.allocatedOn,
          getCustodianShortLabel(a.fromCustodianId),
          getCustodianShortLabel(a.toCustodianId),
          a.receivingAgentCode ?? '',
          a.status,
          a.recordedBy,
          a.confirmedBy ?? '',
          a.confirmedAt ?? '',
          tpl?.code ?? `#${l.templateId}`,
          tpl?.name ?? '',
          l.quantity,
          getPackagingUnitName(l.packagingUnitId),
          l.serialFrom ?? '',
          l.serialTo ?? '',
          l.serialCount ?? '',
        ]);
      }
    }
    downloadCsv(
      'phieu-cap-phat-an-chi.csv',
      [
        tr('Mã phiếu'),
        tr('Ngày cấp'),
        tr('Đơn vị cấp'),
        tr('Cấp cho'),
        tr('Mã đại lý'),
        tr('Trạng thái'),
        tr('Người lập'),
        tr('Người xác nhận'),
        tr('Thời điểm xác nhận'),
        tr('Mã mẫu'),
        tr('Tên mẫu'),
        tr('Số lượng'),
        tr('Đơn vị'),
        tr('Từ seri'),
        tr('Đến seri'),
        tr('Số tờ'),
      ],
      rows,
    );
  };

  const custodianItems = [
    { value: 'ALL', label: tr('Tất cả đơn vị') },
    ...CUSTODIANS.map((c) => ({ value: String(c.id), label: c.shortLabel })),
  ];
  const statusItems = [
    { value: 'ALL', label: tr('Tất cả trạng thái') },
    { value: 'PENDING_CONFIRMATION', label: tr('Chờ xác nhận (PENDING_CONFIRMATION)') },
    { value: 'CONFIRMED', label: tr('Đã xác nhận (CONFIRMED)') },
  ];

  const renderAdjustments = (alloc: Allocation) => (
    <TableRow className="bg-muted/15 text-xs">
      <TableCell />
      <TableCell colSpan={7} className="whitespace-normal">
        <div className="flex flex-col gap-2">
          {alloc.adjustments.map((adjustment, index) => (
            <div key={adjustment.id} data-testid="allocation-adjustment" className="border-l-2 pl-3">
              <p>
                {tr('Điều chỉnh lần')} {index + 1} — {formatDateTime(adjustment.adjustedAt)},{' '}
                {adjustment.adjustedBy}: {adjustment.reason}
              </p>
              <p className="text-muted-foreground">
                {tr('Trước đó: cấp cho')} {getCustodianShortLabel(adjustment.previousToCustodianId)}
                {adjustment.previousReceivingAgentCode
                  ? tr(', đại lý {previousReceivingAgentCode}', {
                    previousReceivingAgentCode: adjustment.previousReceivingAgentCode,
                  })
                  : ''}
              </p>
              <ul className="font-mono text-muted-foreground">
                {adjustment.previousLines.map((line) => (
                  <li key={line.id}>
                    {templateById.get(line.templateId)?.code ?? `#${line.templateId}`}:{' '}
                    {formatNumber(line.quantity)} {getPackagingUnitName(line.packagingUnitId)}
                    {line.serialFrom ? ` (${line.serialFrom} → ${line.serialTo})` : ''}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </TableCell>
    </TableRow>
  );

  const renderGrid = () => {
    if (loading) {
      return (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
        </div>
      );
    }

    if (visibleAllocations.length === 0) {
      return (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ArrowLeftRight />
            </EmptyMedia>
            <EmptyTitle>
              {modeTab === 'pending'
                ? tr('Không có phiếu chờ đơn vị bạn xác nhận')
                : tr('Chưa có phiếu cấp phát nào')}
            </EmptyTitle>
            <EmptyDescription>
              {modeTab === 'pending'
                ? tr('Đơn vị {custodian} hiện không có phiếu giao nhận nào đang chờ xác nhận.', {
                  custodian: getCustodianShortLabel(activeCustodianId),
                })
                : canCreate
                  ? tr('Nhấn "Lập phiếu cấp phát" để luân chuyển ấn chỉ sang đơn vị cấp dưới.')
                  : tr('Các phiếu cấp phát sẽ hiện ở đây.')}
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
            <TableHead>{tr('Ngày cấp')}</TableHead>
            <TableHead>{tr('Đơn vị cấp → Cấp cho')}</TableHead>
            <TableHead>{tr('Mã đại lý')}</TableHead>
            <TableHead>{tr('Trạng thái')}</TableHead>
            <TableHead>{tr('Người lập / Xác nhận')}</TableHead>
            <TableHead className="text-right">{tr('Thao tác')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {visibleAllocations.map((alloc) => {
            const isOpen = expandedAllocs.has(alloc.id);
            const groups = isOpen ? groupAllocationLines(alloc.lines) : [];
            const canConfirm =
              canOperateCustody &&
              alloc.status === 'PENDING_CONFIRMATION' &&
              alloc.toCustodianId === activeCustodianId;
            const canAdjust =
              canOperateCustody &&
              alloc.status === 'PENDING_CONFIRMATION' &&
              alloc.fromCustodianId === activeCustodianId;

            return (
              <Fragment key={alloc.id}>
                <TableRow data-testid="allocation-level1-row">
                  <TableCell>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={tr('Mở rộng phiếu cấp {code}', { code: alloc.code })}
                      aria-expanded={isOpen}
                      onClick={() => toggleAlloc(alloc.id)}
                    >
                      {isOpen ? <ChevronDown /> : <ChevronRight />}
                    </Button>
                  </TableCell>
                  <TableCell className="font-mono text-xs font-semibold">{alloc.code}</TableCell>
                  <TableCell className="text-xs">{alloc.allocatedOn}</TableCell>
                  <TableCell className="text-xs">
                    <span className="font-medium">
                      {getCustodianShortLabel(alloc.fromCustodianId)}
                    </span>{' '}
                    →{' '}
                    <span className="font-medium">
                      {getCustodianShortLabel(alloc.toCustodianId)}
                    </span>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {alloc.receivingAgentCode || '—'}
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={alloc.status} />
                  </TableCell>
                  <TableCell className="text-xs">
                    <div className="flex flex-col">
                      <span>{tr('Lập')}: {alloc.recordedBy}</span>
                      {alloc.confirmedBy ? (
                        <span className="text-muted-foreground">
                          {tr('Xác nhận')}: {alloc.confirmedBy}
                        </span>
                      ) : null}
                      {alloc.allocationRequestId !== null ? <span>{tr('Theo đề nghị của cấp dưới')}</span> : null}
                      {alloc.adjustments.length > 0 ? (
                        <span className="text-muted-foreground">
                          {tr('Đã điều chỉnh {count} lần', { count: alloc.adjustments.length })}
                        </span>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    {canConfirm ? (
                      <Button size="xs" onClick={() => setConfirmTarget(alloc)}>
                        <CheckCircle2 data-icon="inline-start" />
                        {tr('Xác nhận nhận')}
                      </Button>
                    ) : canAdjust ? (
                      <Button size="xs" variant="outline" onClick={() => setAdjustTarget(alloc)}>
                        <Pencil data-icon="inline-start" />
                        {tr('Điều chỉnh')}
                      </Button>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                </TableRow>

                {isOpen
                  ? groups.map((group) => {
                      const groupKey = `${alloc.id}-${group.templateId}`;
                      const groupOpen = expandedGroups.has(groupKey);
                      const tpl = templateById.get(group.templateId);
                      const tplCode = tpl?.code ?? `#${group.templateId}`;

                      return (
                        <Fragment key={groupKey}>
                          <TableRow data-testid="allocation-level2-row" className="bg-muted/40">
                            <TableCell className="pl-6">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-xs"
                                aria-label={tr('Mở rộng nhóm {tplCode} của {code}', { tplCode, code: alloc.code })}
                                aria-expanded={groupOpen}
                                onClick={() => toggleGroup(groupKey)}
                              >
                                {groupOpen ? <ChevronDown /> : <ChevronRight />}
                              </Button>
                            </TableCell>
                            <TableCell colSpan={3} className="text-xs">
                              <span className="font-semibold">{tplCode}</span>
                              {tpl ? ` — ${tpl.name}` : ''}
                            </TableCell>
                            <TableCell className="text-xs">
                              {tr('Tổng SL')}: <strong>{formatNumber(group.totalQuantity)}</strong>
                            </TableCell>
                            <TableCell className="text-xs">
                              {tr('Tổng seri')}:{' '}
                              <strong>
                                {group.totalSerialCount != null
                                  ? formatNumber(group.totalSerialCount)
                                  : '—'}
                              </strong>
                            </TableCell>
                            <TableCell colSpan={2} className="text-right text-xs">
                              {tr('{count} dòng', { count: group.lines.length })}
                            </TableCell>
                          </TableRow>

                          {groupOpen
                            ? group.lines.map((line) => (
                                <TableRow
                                  key={line.id}
                                  data-testid="allocation-level3-row"
                                  className="bg-muted/15 text-xs"
                                >
                                  <TableCell />
                                  <TableCell colSpan={2} className="pl-10">
                                    {formatNumber(line.quantity)}{' '}
                                    {getPackagingUnitName(line.packagingUnitId)}
                                  </TableCell>
                                  <TableCell colSpan={3} className="font-mono">
                                    {line.serialFrom && line.serialTo
                                      ? `${line.serialFrom} → ${line.serialTo}`
                                      : tr('Không quản lý seri')}
                                  </TableCell>
                                  <TableCell colSpan={2} className="text-right">
                                    {line.serialCount != null
                                      ? tr('{count} tờ', { count: formatNumber(line.serialCount) })
                                      : '—'}
                                  </TableCell>
                                </TableRow>
                              ))
                            : null}
                        </Fragment>
                      );
                    })
                  : null}
                {isOpen && alloc.adjustments.length > 0 ? renderAdjustments(alloc) : null}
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
          <h1 className="text-xl font-semibold tracking-tight">{tr('Cấp phát & Xác nhận giao nhận')}</h1>
          <p className="text-sm text-muted-foreground">
            {tr('Quy trình cấp phát 2 bước: lập phiếu khóa tồn kho đang giao nhận, sau đó đơn vị nhận xác nhận để cộng vào tồn kho khả dụng.')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canCreate ? (
            <Button
              onClick={() => {
                setActivePrefill(null);
                setCreateOpen(true);
              }}
            >
              <Plus data-icon="inline-start" />
              {tr('Lập phiếu cấp phát')}
            </Button>
          ) : null}
          <Button variant="outline" onClick={handleExportCsv}>
            <Download data-icon="inline-start" />
            {tr('Xuất CSV')}
          </Button>
        </div>
      </div>

      <ApiErrorBanner error={loadError} />

      <Tabs
        value={modeTab}
        onValueChange={(v) => {
          if (v === 'all' || v === 'pending') setModeTab(v);
        }}
      >
        <TabsList>
          <TabsTrigger value="all">{tr('Tất cả phiếu cấp phát')}</TabsTrigger>
          <TabsTrigger value="pending">
            {tr('Chờ đơn vị tôi xác nhận')} ({pendingConfirmCount})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="all" className="flex flex-col gap-4 pt-3">
          <Card>
            <CardHeader>
              <CardTitle>{tr('Bộ lọc phiếu cấp phát')}</CardTitle>
              <CardDescription>
                {tr('Lọc theo đơn vị cấp, đơn vị nhận, trạng thái, mã đại lý và ngày cấp.')}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-7">
                <Select
                  items={custodianItems}
                  value={fromFilter}
                  onValueChange={(v) => setFromFilter(v ?? 'ALL')}
                >
                  <SelectTrigger aria-label={tr('Lọc đơn vị cấp')} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    <SelectGroup>
                      {custodianItems.map((i) => (
                        <SelectItem key={i.value} value={i.value}>
                          {i.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>

                <Select
                  items={custodianItems}
                  value={toFilter}
                  onValueChange={(v) => setToFilter(v ?? 'ALL')}
                >
                  <SelectTrigger aria-label={tr('Lọc đơn vị nhận cấp phát')} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    <SelectGroup>
                      {custodianItems.map((i) => (
                        <SelectItem key={i.value} value={i.value}>
                          {i.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>

                <Select
                  items={statusItems}
                  value={statusFilter}
                  onValueChange={(v) => setStatusFilter((v as 'ALL' | AllocationStatus) ?? 'ALL')}
                >
                  <SelectTrigger aria-label={tr('Lọc trạng thái cấp phát')} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    <SelectGroup>
                      {statusItems.map((i) => (
                        <SelectItem key={i.value} value={i.value}>
                          {i.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>

                <Input
                  aria-label={tr('Lọc mã đại lý')}
                  placeholder={tr('Mã đại lý...')}
                  value={agentFilter}
                  onChange={(e) => setAgentFilter(e.target.value)}
                />
                <DatePicker
                  aria-label={tr('Cấp từ ngày')}
                  placeholder={tr('Cấp từ ngày')}
                  value={dateFrom}
                  onValueChange={setDateFrom}
                />
                <DatePicker
                  aria-label={tr('Cấp đến ngày')}
                  placeholder={tr('Cấp đến ngày')}
                  value={dateTo}
                  onValueChange={setDateTo}
                />
                <Button variant="outline" onClick={handleResetFilters}>
                  <RotateCcw data-icon="inline-start" />
                  {tr('Tìm mới')}
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-4">
              {renderGrid()}
              <StatusFooter left={tr('Hiển thị {count} phiếu cấp phát', { count: visibleAllocations.length })} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="pending" className="pt-3">
          <Card>
            <CardHeader>
              <CardTitle>{tr('Phiếu chờ {custodian} xác nhận', {
                custodian: getCustodianShortLabel(activeCustodianId),
              })}</CardTitle>
              <CardDescription>
                {tr('Kiểm tra dải seri bàn giao và nhấn "Xác nhận nhận" để hoàn tất tiếp nhận.')}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {renderGrid()}
              <StatusFooter left={tr('{count} phiếu đang chờ xác nhận', { count: visibleAllocations.length })} />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <CreateAllocationSheet
        open={createOpen || adjustTarget !== null}
        onOpenChange={(o) => {
          setCreateOpen(o);
          if (!o) {
            setActivePrefill(null);
            setAdjustTarget(null);
          }
        }}
        templates={templates}
        prefill={activePrefill}
        adjusting={adjustTarget}
      />

      <ConfirmAllocationDialog
        allocation={confirmTarget}
        templates={templates}
        onOpenChange={(o) => !o && setConfirmTarget(null)}
      />
    </div>
  );
}
