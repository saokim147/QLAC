import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Download, RotateCcw, Warehouse } from 'lucide-react';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { StatusFooter } from '@/components/shared/status-footer';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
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
import { describeAgent, sumHeldByAgents } from '@/features/agent-transfers/agent-stock';
import { HOLDING_STATUS_LABELS } from '@/features/declarations/declaration-helpers';
import { translate, useTranslate } from '@/i18n/translate';
import { useActiveCustodianId, useCan, useViewableCustodians } from '@/hooks/auth';
import { useAllCertificateTemplates } from '@/hooks/catalog';
import { useCustodianStock } from '@/hooks/custody';
import { useWorkspaceStore } from '@/stores/workspace-store';
import {
  getCustodianShortLabel,
  getSubordinates,
  getPackagingUnitName,
  getSerialSchema,
} from '@/reference-data';
import type { AgentRef, SerialHolding } from '@/types/custody';
import { downloadCsv } from '@/utils/csv';
import { formatNumber } from '@/utils/format';
import { isSerialWithinRange } from '@/utils/serial-range';

interface CustodianStockPageProps {
  onNavigateToAllocations: () => void;
}

function describeLock(holding: SerialHolding, agents: readonly AgentRef[]): string {
  if (holding.status === 'WITH_AGENT') {
    const agent = agents.find((a) => a.id === holding.retailAgentId);
    return agent ? describeAgent(agent) : '';
  }
  if (holding.lockedByAllocationId != null) return translate('Cấp phát #{lockedByAllocationId}', {
    lockedByAllocationId: holding.lockedByAllocationId,
  });
  if (holding.lockedByRecallId != null) return translate('Thu hồi #{lockedByRecallId}', {
    lockedByRecallId: holding.lockedByRecallId,
  });
  if (holding.temporaryDeclarationId != null) return translate('Khai báo phát sinh #{temporaryDeclarationId}', {
    temporaryDeclarationId: holding.temporaryDeclarationId,
  });
  if (holding.lossReportId != null) return translate('Mất, hỏng #{lossReportId}', {
    lossReportId: holding.lossReportId,
  });
  return '';
}

export function CustodianStockPage({ onNavigateToAllocations }: CustodianStockPageProps) {
  const tr = useTranslate();
  const activeCustodianId = useActiveCustodianId();
  const mayAllocate = useCan('stock.allocate');
  const viewableCustodians = useViewableCustodians();
  const setAllocatePrefill = useWorkspaceStore((s) => s.setAllocatePrefill);

  const [selectedCustodianId, setSelectedCustodianId] = useState<number>(activeCustodianId);

  const [templateFilter, setTemplateFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [serialQuery, setSerialQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'serial' | 'quantity'>('serial');

  useEffect(() => {
    setSelectedCustodianId(activeCustodianId);
  }, [activeCustodianId]);

  const stockQuery = useCustodianStock(selectedCustodianId);
  const templatesQuery = useAllCertificateTemplates();
  const stock = stockQuery.data ?? null;
  const templates = useMemo(() => templatesQuery.data ?? [], [templatesQuery.data]);
  const loading = stockQuery.isPending || templatesQuery.isPending;
  const loadError = stockQuery.error ?? templatesQuery.error;

  const templateById = useMemo(() => new Map(templates.map((t) => [t.id, t])), [templates]);

  const filteredHoldings = useMemo(() => {
    const list = stock?.serialHoldings ?? [];
    return list.filter((h) => {
      if (templateFilter !== 'ALL' && String(h.templateId) !== templateFilter) return false;
      if (statusFilter !== 'ALL' && h.status !== statusFilter) return false;
      if (serialQuery.trim()) {
        const tpl = templateById.get(h.templateId);
        const schema = getSerialSchema(tpl?.certificateDetail?.serialSchemaId);
        if (!isSerialWithinRange(serialQuery, h.serialFrom, h.serialTo, schema)) {
          return false;
        }
      }
      return true;
    });
  }, [stock, templateFilter, statusFilter, serialQuery, templateById]);

  const filteredBalances = useMemo(() => {
    const list = stock?.quantityBalances ?? [];
    return list.filter((b) => {
      if (templateFilter !== 'ALL' && String(b.templateId) !== templateFilter) return false;
      return true;
    });
  }, [stock, templateFilter]);

  const kpi = useMemo(() => {
    const holdings = stock?.serialHoldings ?? [];
    const balances = stock?.quantityBalances ?? [];
    let availableSerials = 0;
    let inTransitSerials = 0;
    let withAgents = 0;
    let issuedCertificates = 0;
    const distinctTemplates = new Set<number>();

    for (const h of holdings) {
      if (h.status === 'LOST' || h.status === 'DAMAGED') continue;
      const count = h.seqTo - h.seqFrom + 1;
      if (h.status === 'ISSUED') {
        issuedCertificates += count;
        continue;
      }
      distinctTemplates.add(h.templateId);
      if (h.status === 'AVAILABLE') availableSerials += count;
      else if (h.status === 'WITH_AGENT') withAgents += count;
      else inTransitSerials += count;
    }

    let availableQuantity = 0;
    for (const b of balances) {
      if (b.availableQuantity > 0 || b.inTransitQuantity > 0) {
        distinctTemplates.add(b.templateId);
      }
      availableQuantity += b.availableQuantity;
      issuedCertificates += b.issuedQuantity;
    }

    for (const b of stock?.agentBalances ?? []) {
      distinctTemplates.add(b.templateId);
      withAgents += b.heldQuantity;
    }

    return {
      withAgents,
      availableSerials,
      inTransitSerials,
      availableQuantity,
      issuedCertificates,
      heldTemplateCount: distinctTemplates.size,
    };
  }, [stock]);

  const handleReset = () => {
    setSelectedCustodianId(activeCustodianId);
    setTemplateFilter('ALL');
    setStatusFilter('ALL');
    setSerialQuery('');
  };

  const handleAllocateRange = (holding: SerialHolding) => {
    setAllocatePrefill({
      templateId: holding.templateId,
      serialFrom: holding.serialFrom,
      serialTo: holding.serialTo,
      fromCustodianId: holding.custodianId,
    });
    onNavigateToAllocations();
  };

  const handleExportCsv = () => {
    if (activeTab === 'serial') {
      downloadCsv(
        `ton-kho-seri-don-vi-${selectedCustodianId}.csv`,
        [
          tr('Đơn vị'),
          tr('Mã mẫu'),
          tr('Tên mẫu'),
          tr('Nghiệp vụ'),
          tr('Từ seri'),
          tr('Đến seri'),
          tr('Số lượng tờ'),
          tr('Trạng thái'),
          tr('Phiếu giữ'),
        ],
        filteredHoldings.map((h) => {
          const tpl = templateById.get(h.templateId);
          return [
            getCustodianShortLabel(h.custodianId),
            tpl?.code ?? `#${h.templateId}`,
            tpl?.name ?? '',
            tpl?.lineOfBusiness ?? '',
            h.serialFrom,
            h.serialTo,
            h.seqTo - h.seqFrom + 1,
            h.status,
            describeLock(h, stock?.agents ?? []),
          ];
        }),
      );
    } else {
      downloadCsv(
        `ton-kho-so-luong-don-vi-${selectedCustodianId}.csv`,
        [tr('Đơn vị'), tr('Mã mẫu'), tr('Tên mẫu'), tr('Đơn vị quản lý'), tr('Khả dụng'), tr('Đang giao nhận'), tr('Đại lý đang giữ'), tr('Tổng cộng'), tr('Đã phát hành'), tr('Mất'), tr('Hỏng')],
        filteredBalances.map((b) => {
          const tpl = templateById.get(b.templateId);
          return [
            getCustodianShortLabel(b.custodianId),
            tpl?.code ?? `#${b.templateId}`,
            tpl?.name ?? '',
            getPackagingUnitName(b.managementUnitId),
            b.availableQuantity,
            b.inTransitQuantity,
            sumHeldByAgents(stockQuery.data, b.templateId),
            b.availableQuantity + b.inTransitQuantity + sumHeldByAgents(stockQuery.data, b.templateId),
            b.issuedQuantity,
            b.lostQuantity,
            b.damagedQuantity,
          ];
        }),
      );
    }
  };

  const custodianItems = viewableCustodians.map((c) => ({ value: String(c.id), label: c.shortLabel }));
  const templateItems = [
    { value: 'ALL', label: tr('Tất cả mẫu') },
    ...templates.map((t) => ({ value: String(t.id), label: `${t.code} v${t.version} — ${t.name}` })),
  ];
  const statusItems = [
    { value: 'ALL', label: tr('Tất cả trạng thái') },
    ...Object.entries(HOLDING_STATUS_LABELS).map(([value, label]) => ({ value, label: tr(label) })),
  ];

  const filteredSerialTotal = filteredHoldings.reduce((s, h) => s + (h.seqTo - h.seqFrom + 1), 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold tracking-tight">{tr('Tồn kho')}</h1>

        <Button variant="outline" onClick={handleExportCsv}>
          <Download data-icon="inline-start" />
          {tr('Xuất CSV')}
        </Button>
      </div>

      <ApiErrorBanner error={loadError} />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <Card size="sm">
          <CardHeader>
            <CardDescription>{tr('Tờ khả dụng')}</CardDescription>
            <CardTitle
              data-testid="kpi-available-serials"
              className="font-mono text-2xl tabular-nums"
            >
              {formatNumber(kpi.availableSerials)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card size="sm">
          <CardHeader>
            <CardDescription>{tr('Tờ đang giao nhận')}</CardDescription>
            <CardTitle
              data-testid="kpi-intransit-serials"
              className="font-mono text-2xl tabular-nums"
            >
              {formatNumber(kpi.inTransitSerials)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card size="sm">
          <CardHeader>
            <CardDescription>{tr('Không seri, khả dụng')}</CardDescription>
            <CardTitle
              data-testid="kpi-available-quantity"
              className="font-mono text-2xl tabular-nums"
            >
              {formatNumber(kpi.availableQuantity)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card size="sm">
          <CardHeader>
            <CardDescription>{tr('Đại lý đang giữ')}</CardDescription>
            <CardTitle data-testid="kpi-with-agents" className="font-mono text-2xl tabular-nums">
              {formatNumber(kpi.withAgents)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card size="sm">
          <CardHeader>
            <CardDescription>{tr('Đã phát hành')}</CardDescription>
            <CardTitle data-testid="kpi-issued" className="font-mono text-2xl tabular-nums">
              {formatNumber(kpi.issuedCertificates)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card size="sm">
          <CardHeader>
            <CardDescription>{tr('Số mẫu')}</CardDescription>
            <CardTitle
              data-testid="kpi-held-templates"
              className="font-mono text-2xl tabular-nums"
            >
              {formatNumber(kpi.heldTemplateCount)}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{tr('Bộ lọc tra cứu tồn kho')}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
            <Select
              items={custodianItems}
              value={String(selectedCustodianId)}
              onValueChange={(v) => v && setSelectedCustodianId(Number(v))}
            >
              <SelectTrigger aria-label={tr('Chọn đơn vị xem tồn kho')} className="w-full">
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
              items={templateItems}
              value={templateFilter}
              onValueChange={(v) => setTemplateFilter(v ?? 'ALL')}
            >
              <SelectTrigger aria-label={tr('Lọc mẫu ấn chỉ tồn kho')} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectGroup>
                  {templateItems.map((i) => (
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
              onValueChange={(v) => setStatusFilter(v ?? 'ALL')}
            >
              <SelectTrigger aria-label={tr('Lọc trạng thái nắm giữ')} className="w-full">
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
              aria-label={tr('Tìm theo số seri')}
              placeholder={tr('Số seri')}
              value={serialQuery}
              onChange={(e) => setSerialQuery(e.target.value)}
            />

            <Button variant="outline" onClick={handleReset}>
              <RotateCcw data-icon="inline-start" />
              {tr('Tìm mới')}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-4">
          <Tabs
            value={activeTab}
            onValueChange={(v) => {
              if (v === 'serial' || v === 'quantity') setActiveTab(v);
            }}
          >
            <TabsList>
              <TabsTrigger value="serial">
                {tr('Theo seri')} ({filteredHoldings.length})
              </TabsTrigger>
              <TabsTrigger value="quantity">
                {tr('Theo số lượng')} ({filteredBalances.length})
              </TabsTrigger>
            </TabsList>

            <TabsContent value="serial" className="pt-3">
              {loading ? (
                <div className="flex flex-col gap-2">
                  <Skeleton className="h-9 w-full" />
                  <Skeleton className="h-9 w-full" />
                </div>
              ) : filteredHoldings.length === 0 ? (
                <Empty>
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <Warehouse />
                    </EmptyMedia>
                    <EmptyTitle>{tr('Không có dải seri nào')}</EmptyTitle>
                  </EmptyHeader>
                </Empty>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{tr('Mẫu ấn chỉ')}</TableHead>
                      <TableHead>{tr('Nghiệp vụ')}</TableHead>
                      <TableHead>{tr('Từ seri')}</TableHead>
                      <TableHead>{tr('Đến seri')}</TableHead>
                      <TableHead className="text-right">{tr('Số lượng tờ')}</TableHead>
                      <TableHead>{tr('Trạng thái')}</TableHead>
                      <TableHead>{tr('Phiếu giữ')}</TableHead>
                      <TableHead className="text-right">{tr('Thao tác')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredHoldings.map((h) => {
                      const tpl = templateById.get(h.templateId);
                      const count = h.seqTo - h.seqFrom + 1;
                      const canAllocate =
                        mayAllocate &&
                        h.status === 'AVAILABLE' &&
                        h.custodianId === activeCustodianId &&
                        getSubordinates(activeCustodianId).length > 0;

                      return (
                        <TableRow key={h.id} data-testid="serial-holding-row">
                          <TableCell>
                            <div className="flex flex-col">
                              <span className="font-medium">
                                {tpl ? `${tpl.code} v${tpl.version}` : `#${h.templateId}`}
                              </span>
                              {tpl ? (
                                <span className="max-w-64 truncate text-xs text-muted-foreground">
                                  {tpl.name}
                                </span>
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell className="text-xs">{tpl?.lineOfBusiness || '—'}</TableCell>
                          <TableCell className="font-mono text-xs">{h.serialFrom}</TableCell>
                          <TableCell className="font-mono text-xs">{h.serialTo}</TableCell>
                          <TableCell className="text-right font-mono text-xs font-medium">
                            {formatNumber(count)}
                          </TableCell>
                          <TableCell>
                            <StatusBadge status={h.status}>{tr(HOLDING_STATUS_LABELS[h.status])}</StatusBadge>
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            {describeLock(h, stock?.agents ?? []) || '—'}
                          </TableCell>
                          <TableCell className="text-right">
                            {canAllocate ? (
                              <Button
                                size="xs"
                                variant="outline"
                                onClick={() => handleAllocateRange(h)}
                              >
                                <ArrowUpRight data-icon="inline-start" />
                                {tr('Cấp phát')}
                              </Button>
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </TabsContent>

            <TabsContent value="quantity" className="pt-3">
              {loading ? (
                <div className="flex flex-col gap-2">
                  <Skeleton className="h-9 w-full" />
                  <Skeleton className="h-9 w-full" />
                </div>
              ) : filteredBalances.length === 0 ? (
                <Empty>
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <Warehouse />
                    </EmptyMedia>
                    <EmptyTitle>{tr('Không có ấn chỉ theo số lượng')}</EmptyTitle>
                  </EmptyHeader>
                </Empty>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{tr('Mẫu ấn chỉ')}</TableHead>
                      <TableHead>{tr('Đơn vị quản lý')}</TableHead>
                      <TableHead className="text-right">{tr('Khả dụng')}</TableHead>
                      <TableHead className="text-right">{tr('Đang giao nhận')}</TableHead>
                      <TableHead className="text-right">{tr('Đại lý đang giữ')}</TableHead>
                      <TableHead className="text-right">{tr('Tổng cộng')}</TableHead>
                      <TableHead className="text-right">{tr('Đã phát hành')}</TableHead>
                      <TableHead className="text-right">{tr('Mất')}</TableHead>
                      <TableHead className="text-right">{tr('Hỏng')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredBalances.map((b) => {
                      const tpl = templateById.get(b.templateId);
                      const heldByAgents = sumHeldByAgents(stockQuery.data, b.templateId);
                      return (
                        <TableRow
                          key={`${b.custodianId}-${b.templateId}`}
                          data-testid="quantity-balance-row"
                        >
                          <TableCell>
                            <div className="flex flex-col">
                              <span className="font-medium">
                                {tpl ? `${tpl.code} v${tpl.version}` : `#${b.templateId}`}
                              </span>
                              {tpl ? (
                                <span className="max-w-72 truncate text-xs text-muted-foreground">
                                  {tpl.name}
                                </span>
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell className="text-xs">
                            {getPackagingUnitName(b.managementUnitId)}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs font-semibold">
                            {formatNumber(b.availableQuantity)}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs">
                            {formatNumber(b.inTransitQuantity)}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs">
                            {formatNumber(heldByAgents)}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs font-medium">
                            {formatNumber(b.availableQuantity + b.inTransitQuantity + heldByAgents)}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs">
                            {formatNumber(b.issuedQuantity)}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs">
                            {formatNumber(b.lostQuantity)}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs">
                            {formatNumber(b.damagedQuantity)}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </TabsContent>
          </Tabs>

          <StatusFooter
            left={tr('{custodian} · {ranges} dải seri · {balances} mẫu không seri', {
              custodian: getCustodianShortLabel(selectedCustodianId),
              ranges: filteredHoldings.length,
              balances: filteredBalances.length,
            })}
            right={<span>{tr('Tổng số tờ')}: {formatNumber(filteredSerialTotal)}</span>}
          />
        </CardContent>
      </Card>
    </div>
  );
}
