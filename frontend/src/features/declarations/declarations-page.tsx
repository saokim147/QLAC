import { useMemo, useState } from 'react';
import { BadgeCheck, Download, Plus } from 'lucide-react';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { FilterSelect } from '@/components/shared/filter-select';
import { StatusBadge } from '@/components/shared/status-badge';
import { StatusFooter } from '@/components/shared/status-footer';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { describeAgent } from '@/features/agent-transfers/agent-stock';
import { SerialLookupCard } from '@/features/serials/serial-lookup-card';
import {
  useActiveCustodianId,
  useCanOperateCustody,
  useCounterpartCustodians,
  useDeclarableCustodians,
} from '@/hooks/auth';
import { useAllCertificateTemplates } from '@/hooks/catalog';
import { useTemporaryDeclarations } from '@/hooks/custody';
import { useTranslate } from '@/i18n/translate';
import { getCustodianShortLabel, getPackagingUnitName } from '@/reference-data';
import type { SerialMatch, TemporaryDeclaration, TemporaryDeclarationStatus } from '@/types/custody';
import { downloadCsv } from '@/utils/csv';
import { formatDateTime, formatNumber } from '@/utils/format';
import { CancelDeclarationDialog } from './cancel-declaration-dialog';
import {
  canCancelDeclaration,
  DECLARATION_STATUS_LABELS,
  describeSerials,
  ISSUANCE_SOURCE_LABELS,
  type DeclarationPrefill,
} from './declaration-helpers';
import { RecordDeclarationSheet } from './record-declaration-sheet';

export function DeclarationsPage() {
  const tr = useTranslate();
  const counterparts = useCounterpartCustodians();
  const activeCustodianId = useActiveCustodianId();
  const canOperateCustody = useCanOperateCustody();
  const [status, setStatus] = useState('ALL');
  const [holder, setHolder] = useState('ALL');
  const [recording, setRecording] = useState<{ prefill: DeclarationPrefill | null } | null>(null);
  const [cancelling, setCancelling] = useState<TemporaryDeclaration | null>(null);

  const listQuery = useTemporaryDeclarations({
    status: status === 'ALL' ? null : (status as TemporaryDeclarationStatus),
    holderCustodianId: holder === 'ALL' ? null : Number(holder),
  });
  const templatesQuery = useAllCertificateTemplates();
  const templates = useMemo(() => templatesQuery.data ?? [], [templatesQuery.data]);
  const templateById = useMemo(() => new Map(templates.map((t) => [t.id, t])), [templates]);
  const declarations = listQuery.data ?? [];

  const holders = useDeclarableCustodians();
  const canDeclareFor = (custodianId: number) =>
    canOperateCustody && holders.some((unit) => unit.id === custodianId);

  const statusItems = [
    { value: 'ALL', label: tr('Tất cả trạng thái') },
    ...Object.entries(DECLARATION_STATUS_LABELS).map(([value, label]) => ({ value, label: tr(label) })),
  ];
  const holderItems = [
    { value: 'ALL', label: tr('Tất cả đơn vị') },
    ...counterparts.filter((c) => c.parentId !== null).map((c) => ({ value: String(c.id), label: c.shortLabel })),
  ];

  const templateCode = (id: number) => templateById.get(id)?.code ?? `#${id}`;
  const unitName = (id: number) => {
    const template = templateById.get(id);
    return template?.certificateDetail?.trackingMode === 'SERIALIZED'
      ? tr('seri')
      : getPackagingUnitName(template?.managementUnitId);
  };

  const renderLookupAction = ({ holding, serial }: SerialMatch) =>
    (holding.status === 'AVAILABLE' || holding.status === 'WITH_AGENT') && canDeclareFor(holding.custodianId) ? (
      <Button
        size="xs"
        onClick={() =>
          setRecording({
            prefill: {
              holderCustodianId: holding.custodianId,
              retailAgentId: holding.retailAgentId,
              templateId: holding.templateId,
              serial,
            },
          })
        }
      >
        {tr('Khai báo đã bán')}
      </Button>
    ) : null;

  const handleExportCsv = () =>
    downloadCsv(
      'khai-bao-phat-sinh-tam-thoi.csv',
      [
        '#',
        tr('Thời gian phát hành'),
        tr('Đơn vị bán'),
        tr('Đại lý'),
        tr('Nguồn tin'),
        tr('Trạng thái'),
        tr('Mã mẫu'),
        tr('Số lượng'),
        tr('Đơn vị tính'),
        tr('Từ seri'),
        tr('Đến seri'),
        tr('Đơn vị khai báo'),
        tr('Người ghi nhận'),
        tr('Thời gian ghi nhận'),
        tr('Người hủy'),
        tr('Lý do hủy'),
      ],
      declarations.flatMap((d) =>
        d.lines.map((line) => [
          d.id,
          formatDateTime(d.issuedAt),
          getCustodianShortLabel(d.holderCustodianId),
          d.retailAgent ? describeAgent(d.retailAgent) : '',
          tr(ISSUANCE_SOURCE_LABELS[d.source]),
          tr(DECLARATION_STATUS_LABELS[d.status]),
          templateCode(line.templateId),
          line.quantity,
          unitName(line.templateId),
          line.serialFrom,
          line.serialTo,
          getCustodianShortLabel(d.declaringCustodianId),
          d.recordedBy,
          formatDateTime(d.recordedAt),
          d.cancelledBy,
          d.cancelReason,
        ]),
      ),
    );

  const renderGrid = () => {
    if (listQuery.isPending || templatesQuery.isPending) return <Skeleton className="h-20 w-full" />;
    if (declarations.length === 0) {
      return (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <BadgeCheck />
            </EmptyMedia>
            <EmptyTitle>{tr('Chưa có khai báo nào')}</EmptyTitle>
          </EmptyHeader>
        </Empty>
      );
    }

    return (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>#</TableHead>
            <TableHead>{tr('Thời gian phát hành')}</TableHead>
            <TableHead>{tr('Đơn vị bán')}</TableHead>
            <TableHead>{tr('Ấn chỉ đã bán')}</TableHead>
            <TableHead>{tr('Nguồn tin')}</TableHead>
            <TableHead>{tr('Trạng thái')}</TableHead>
            <TableHead>{tr('Người ghi nhận')}</TableHead>
            <TableHead className="text-right">{tr('Thao tác')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {declarations.map((d) => (
            <TableRow key={d.id} data-testid="declaration-row">
              <TableCell className="font-mono text-xs font-semibold">{d.id}</TableCell>
              <TableCell className="text-xs">{formatDateTime(d.issuedAt)}</TableCell>
              <TableCell className="text-xs font-medium">
                {getCustodianShortLabel(d.holderCustodianId)}
                {d.retailAgent ? (
                  <p className="font-normal text-muted-foreground">{describeAgent(d.retailAgent)}</p>
                ) : null}
              </TableCell>
              <TableCell className="text-xs">
                <ul className="flex flex-col gap-1">
                  {d.lines.map((line) => (
                    <li key={line.id}>
                      <strong>{templateCode(line.templateId)}</strong>: {formatNumber(line.quantity)}{' '}
                      {unitName(line.templateId)}
                      {line.serialFrom ? <span className="font-mono"> ({describeSerials(line)})</span> : null}
                    </li>
                  ))}
                </ul>
              </TableCell>
              <TableCell className="text-xs">{tr(ISSUANCE_SOURCE_LABELS[d.source])}</TableCell>
              <TableCell className="text-xs whitespace-normal">
                <StatusBadge status={d.status}>{tr(DECLARATION_STATUS_LABELS[d.status])}</StatusBadge>
                {d.cancelReason ? (
                  <p className="mt-1 text-muted-foreground">
                    {d.cancelledBy}: {d.cancelReason}
                  </p>
                ) : null}
              </TableCell>
              <TableCell className="text-xs">{d.recordedBy}</TableCell>
              <TableCell className="text-right">
                {canOperateCustody && canCancelDeclaration(d, activeCustodianId) ? (
                  <Button size="xs" variant="outline" onClick={() => setCancelling(d)}>
                    {tr('Hủy khai báo')}
                  </Button>
                ) : (
                  <span className="text-xs text-muted-foreground">—</span>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold tracking-tight">{tr('Khai báo phát sinh')}</h1>
        <div className="flex flex-wrap items-center gap-2">
          {canOperateCustody ? (
            <Button onClick={() => setRecording({ prefill: null })}>
              <Plus data-icon="inline-start" />
              {tr('Lập khai báo')}
            </Button>
          ) : null}
          <Button variant="outline" onClick={handleExportCsv}>
            <Download data-icon="inline-start" />
            {tr('Xuất CSV')}
          </Button>
        </div>
      </div>

      <ApiErrorBanner error={listQuery.error ?? templatesQuery.error} />

      <SerialLookupCard templates={templates} renderAction={renderLookupAction} />

      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>{tr('Danh sách khai báo')}</CardTitle>
          <div className="flex flex-wrap gap-2">
            <FilterSelect label={tr('Lọc đơn vị bán')} items={holderItems} value={holder} onChange={setHolder} />
            <FilterSelect
              label={tr('Lọc trạng thái khai báo')}
              items={statusItems}
              value={status}
              onChange={setStatus}
            />
          </div>
        </CardHeader>
        <CardContent>
          {renderGrid()}
          <StatusFooter left={tr('{count} khai báo', { count: declarations.length })} />
        </CardContent>
      </Card>

      {recording ? (
        <RecordDeclarationSheet
          custodianId={activeCustodianId}
          templates={templates}
          prefill={recording.prefill}
          onClose={() => setRecording(null)}
        />
      ) : null}
      {cancelling ? (
        <CancelDeclarationDialog
          declaration={cancelling}
          custodianId={activeCustodianId}
          onClose={() => setCancelling(null)}
        />
      ) : null}
    </div>
  );
}
