import { useMemo, useState } from 'react';
import { Plus, TriangleAlert } from 'lucide-react';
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
import { describeSerials } from '@/features/declarations/declaration-helpers';
import { useActiveCustodianId, useCan, useCounterpartCustodians, useIsAdmin } from '@/hooks/auth';
import { useAllCertificateTemplates } from '@/hooks/catalog';
import { useLossReports } from '@/hooks/custody';
import { useTranslate } from '@/i18n/translate';
import { getCustodianShortLabel, getPackagingUnitName } from '@/reference-data';
import type { LossDecision, LossReport, LossReportStatus } from '@/types/custody';
import { formatDateTime, formatNumber } from '@/utils/format';
import { DecideLossDialog } from './decide-loss-dialog';
import { awaitsDecisionBy, LOSS_KIND_LABELS, LOSS_STATUS_LABELS } from './loss-helpers';
import { RecordLossSheet } from './record-loss-sheet';

export function LossReportsPage() {
  const tr = useTranslate();
  const counterparts = useCounterpartCustodians();
  const activeCustodianId = useActiveCustodianId();
  const mayReport = useCan('loss.report');
  const mayApprove = useCan('loss.approve');
  const isAdmin = useIsAdmin();
  const [status, setStatus] = useState('ALL');
  const [unit, setUnit] = useState('ALL');
  const [recording, setRecording] = useState(false);
  const [deciding, setDeciding] = useState<{ report: LossReport; decision: LossDecision } | null>(null);

  const listQuery = useLossReports({
    status: status === 'ALL' ? null : (status as LossReportStatus),
    custodianId: unit === 'ALL' ? null : Number(unit),
  });
  const templatesQuery = useAllCertificateTemplates();
  const templates = useMemo(() => templatesQuery.data ?? [], [templatesQuery.data]);
  const templateById = useMemo(() => new Map(templates.map((t) => [t.id, t])), [templates]);
  const reports = listQuery.data ?? [];

  const statusItems = [
    { value: 'ALL', label: tr('Tất cả trạng thái') },
    ...Object.entries(LOSS_STATUS_LABELS).map(([value, label]) => ({ value, label: tr(label) })),
  ];
  const unitItems = [
    { value: 'ALL', label: tr('Tất cả đơn vị') },
    ...counterparts.map((c) => ({ value: String(c.id), label: c.shortLabel })),
  ];

  const templateCode = (id: number) => templateById.get(id)?.code ?? `#${id}`;
  const unitName = (id: number) => {
    const template = templateById.get(id);
    return template?.certificateDetail?.trackingMode === 'SERIALIZED'
      ? tr('seri')
      : getPackagingUnitName(template?.managementUnitId);
  };

  const renderGrid = () => {
    if (listQuery.isPending || templatesQuery.isPending) return <Skeleton className="h-20 w-full" />;
    if (reports.length === 0) {
      return (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <TriangleAlert />
            </EmptyMedia>
            <EmptyTitle>{tr('Chưa có phiếu nào')}</EmptyTitle>
          </EmptyHeader>
        </Empty>
      );
    }

    return (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{tr('Mã phiếu')}</TableHead>
            <TableHead>{tr('Loại phiếu')}</TableHead>
            <TableHead>{tr('Đơn vị')}</TableHead>
            <TableHead>{tr('Ấn chỉ mất, hỏng')}</TableHead>
            <TableHead>{tr('Lý do')}</TableHead>
            <TableHead>{tr('Ngày phát hiện')}</TableHead>
            <TableHead>{tr('Trạng thái')}</TableHead>
            <TableHead className="text-right">{tr('Thao tác')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {reports.map((report) => (
            <TableRow key={report.id} data-testid="loss-report-row">
              <TableCell className="font-mono text-xs font-semibold">{report.code}</TableCell>
              <TableCell className="text-xs">{tr(LOSS_KIND_LABELS[report.kind])}</TableCell>
              <TableCell className="text-xs font-medium">
                {getCustodianShortLabel(report.custodianId)}
                {report.retailAgent ? (
                  <p className="font-normal text-muted-foreground">{describeAgent(report.retailAgent)}</p>
                ) : null}
              </TableCell>
              <TableCell className="text-xs">
                <ul className="flex flex-col gap-1">
                  {report.lines.map((line) => (
                    <li key={line.id}>
                      <strong>{templateCode(line.templateId)}</strong>: {formatNumber(line.quantity)}{' '}
                      {unitName(line.templateId)}
                      {line.serialFrom ? <span className="font-mono"> ({describeSerials(line)})</span> : null}
                    </li>
                  ))}
                </ul>
              </TableCell>
              <TableCell className="text-xs whitespace-normal">{report.reason}</TableCell>
              <TableCell className="text-xs">{report.discoveredOn}</TableCell>
              <TableCell className="text-xs whitespace-normal">
                <StatusBadge status={report.status}>{tr(LOSS_STATUS_LABELS[report.status])}</StatusBadge>
                {report.decidedBy ? (
                  <p className="mt-1 text-muted-foreground">
                    {report.decidedBy}, {formatDateTime(report.decidedAt)}
                    {report.rejectionReason ? `: ${report.rejectionReason}` : null}
                  </p>
                ) : null}
              </TableCell>
              <TableCell className="text-right">
                {mayApprove && awaitsDecisionBy(report, activeCustodianId, isAdmin) ? (
                  <div className="flex justify-end gap-2">
                    <Button size="xs" onClick={() => setDeciding({ report, decision: 'approve' })}>
                      {tr('Duyệt')}
                    </Button>
                    <Button size="xs" variant="outline" onClick={() => setDeciding({ report, decision: 'reject' })}>
                      {tr('Từ chối')}
                    </Button>
                  </div>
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
        <h1 className="text-xl font-semibold tracking-tight">{tr('Ấn chỉ mất, hỏng')}</h1>
        {mayReport ? (
          <Button onClick={() => setRecording(true)}>
            <Plus data-icon="inline-start" />
            {tr('Lập phiếu')}
          </Button>
        ) : null}
      </div>

      <ApiErrorBanner error={listQuery.error ?? templatesQuery.error} />

      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>{tr('Danh sách phiếu')}</CardTitle>
          <div className="flex flex-wrap gap-2">
            <FilterSelect label={tr('Lọc đơn vị')} items={unitItems} value={unit} onChange={setUnit} />
            <FilterSelect label={tr('Lọc trạng thái phiếu')} items={statusItems} value={status} onChange={setStatus} />
          </div>
        </CardHeader>
        <CardContent>
          {renderGrid()}
          <StatusFooter left={tr('{count} phiếu', { count: reports.length })} />
        </CardContent>
      </Card>

      {recording ? (
        <RecordLossSheet
          custodianId={activeCustodianId}
          templates={templates}
          onClose={() => setRecording(false)}
        />
      ) : null}
      {deciding ? (
        <DecideLossDialog
          report={deciding.report}
          decision={deciding.decision}
          custodianId={activeCustodianId}
          onClose={() => setDeciding(null)}
        />
      ) : null}
    </div>
  );
}
