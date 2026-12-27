import { useMemo, useState } from 'react';
import { Handshake, Plus, Undo2 } from 'lucide-react';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { StatusBadge } from '@/components/shared/status-badge';
import { StatusFooter } from '@/components/shared/status-footer';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { describeSerials } from '@/features/declarations/declaration-helpers';
import { RecordDeclarationSheet } from '@/features/declarations/record-declaration-sheet';
import { useActiveCustodianId, useCan } from '@/hooks/auth';
import { useAllCertificateTemplates } from '@/hooks/catalog';
import { useAgentTransfers, useCustodianStock } from '@/hooks/custody';
import { useTranslate } from '@/i18n/translate';
import { getPackagingUnitName } from '@/reference-data';
import type { AgentRef, AgentTransferDirection } from '@/types/custody';
import { formatNumber } from '@/utils/format';
import { describeAgent, listAgentStock, TRANSFER_DIRECTION_LABELS, type AgentStockRow } from './agent-stock';
import { AgentTransferSheet } from './agent-transfer-sheet';

type OpenSheet =
  | { kind: 'transfer'; direction: AgentTransferDirection; agent: AgentRef | null }
  | { kind: 'declaration'; row: AgentStockRow };

export function AgentTransfersPage() {
  const tr = useTranslate();
  const custodianId = useActiveCustodianId();
  const mayTransfer = useCan('agent_stock.transfer');
  const mayDeclare = useCan('sales.declare');
  const [sheet, setSheet] = useState<OpenSheet | null>(null);
  const closeSheet = () => setSheet(null);

  const stockQuery = useCustodianStock(custodianId);
  const transfersQuery = useAgentTransfers(custodianId);
  const templatesQuery = useAllCertificateTemplates();
  const templates = useMemo(() => templatesQuery.data ?? [], [templatesQuery.data]);
  const templateById = useMemo(() => new Map(templates.map((t) => [t.id, t])), [templates]);
  const held = useMemo(() => listAgentStock(stockQuery.data), [stockQuery.data]);
  const transfers = transfersQuery.data ?? [];

  const templateCode = (id: number) => templateById.get(id)?.code ?? `#${id}`;
  const unitName = (id: number) => {
    const template = templateById.get(id);
    return template?.certificateDetail?.trackingMode === 'SERIALIZED'
      ? tr('seri')
      : getPackagingUnitName(template?.managementUnitId);
  };

  const renderEmpty = (title: string) => (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Handshake />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
      </EmptyHeader>
    </Empty>
  );

  const renderHeld = () => {
    if (stockQuery.isPending || templatesQuery.isPending) return <Skeleton className="h-20 w-full" />;
    if (held.length === 0) return renderEmpty(tr('Chưa có đại lý nào giữ ấn chỉ'));
    return (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{tr('Đại lý')}</TableHead>
            <TableHead>{tr('Mẫu ấn chỉ')}</TableHead>
            <TableHead className="text-right">{tr('Số lượng')}</TableHead>
            <TableHead>{tr('Dải seri')}</TableHead>
            <TableHead className="text-right">{tr('Thao tác')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {held.map((row) => (
            <TableRow key={`${row.agent.id}-${row.templateId}`} data-testid="agent-stock-row">
              <TableCell className="text-xs font-medium">{describeAgent(row.agent)}</TableCell>
              <TableCell className="text-xs">{templateCode(row.templateId)}</TableCell>
              <TableCell className="text-right text-xs">
                {formatNumber(row.quantity)} {unitName(row.templateId)}
              </TableCell>
              <TableCell className="font-mono text-xs whitespace-normal">
                {row.holdings.map(describeSerials).join(', ') || '—'}
              </TableCell>
              <TableCell>
                <div className="flex justify-end gap-1.5">
                  {mayDeclare ? (
                    <Button size="xs" onClick={() => setSheet({ kind: 'declaration', row })}>
                      {tr('Khai báo đã bán')}
                    </Button>
                  ) : null}
                  {mayTransfer ? (
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => setSheet({ kind: 'transfer', direction: 'FROM_AGENT', agent: row.agent })}
                    >
                      {tr('Nhận lại')}
                    </Button>
                  ) : null}
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  };

  const renderTransfers = () => {
    if (transfersQuery.isPending || templatesQuery.isPending) return <Skeleton className="h-20 w-full" />;
    if (transfers.length === 0) return renderEmpty(tr('Chưa có phiếu giao nhận nào'));
    return (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{tr('Mã phiếu')}</TableHead>
            <TableHead>{tr('Loại phiếu')}</TableHead>
            <TableHead>{tr('Ngày giao nhận')}</TableHead>
            <TableHead>{tr('Đại lý')}</TableHead>
            <TableHead>{tr('Ấn chỉ giao nhận')}</TableHead>
            <TableHead>{tr('Ghi chú')}</TableHead>
            <TableHead>{tr('Người ghi nhận')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {transfers.map((transfer) => (
            <TableRow key={transfer.id} data-testid="agent-transfer-row">
              <TableCell className="font-mono text-xs font-semibold">{transfer.code}</TableCell>
              <TableCell>
                <StatusBadge status={transfer.direction}>
                  {tr(TRANSFER_DIRECTION_LABELS[transfer.direction])}
                </StatusBadge>
              </TableCell>
              <TableCell className="text-xs">{transfer.transferredOn}</TableCell>
              <TableCell className="text-xs font-medium">{describeAgent(transfer.retailAgent)}</TableCell>
              <TableCell className="text-xs">
                <ul className="flex flex-col gap-1">
                  {transfer.lines.map((line) => (
                    <li key={line.id}>
                      <strong>{templateCode(line.templateId)}</strong>: {formatNumber(line.quantity)}{' '}
                      {unitName(line.templateId)}
                      {line.serialFrom ? <span className="font-mono"> ({describeSerials(line)})</span> : null}
                    </li>
                  ))}
                </ul>
              </TableCell>
              <TableCell className="text-xs whitespace-normal">{transfer.note ?? '—'}</TableCell>
              <TableCell className="text-xs">{transfer.recordedBy}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold tracking-tight">{tr('Ấn chỉ giao đại lý')}</h1>
        {mayTransfer ? (
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setSheet({ kind: 'transfer', direction: 'TO_AGENT', agent: null })}>
              <Plus data-icon="inline-start" />
              {tr('Giao cho đại lý')}
            </Button>
            <Button
              variant="outline"
              disabled={held.length === 0}
              onClick={() => setSheet({ kind: 'transfer', direction: 'FROM_AGENT', agent: null })}
            >
              <Undo2 data-icon="inline-start" />
              {tr('Nhận lại từ đại lý')}
            </Button>
          </div>
        ) : null}
      </div>

      <ApiErrorBanner error={stockQuery.error ?? transfersQuery.error ?? templatesQuery.error} />

      <Card>
        <CardHeader>
          <CardTitle>{tr('Đại lý đang giữ')}</CardTitle>
        </CardHeader>
        <CardContent>{renderHeld()}</CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{tr('Phiếu giao nhận với đại lý')}</CardTitle>
        </CardHeader>
        <CardContent>
          {renderTransfers()}
          <StatusFooter left={tr('{count} phiếu giao nhận', { count: transfers.length })} />
        </CardContent>
      </Card>

      {sheet?.kind === 'transfer' ? (
        <AgentTransferSheet
          direction={sheet.direction}
          custodianId={custodianId}
          templates={templates}
          agent={sheet.agent}
          onClose={closeSheet}
        />
      ) : null}
      {sheet?.kind === 'declaration' ? (
        <RecordDeclarationSheet
          custodianId={custodianId}
          templates={templates}
          prefill={{
            holderCustodianId: custodianId,
            retailAgentId: sheet.row.agent.id,
            templateId: sheet.row.templateId,
            serial: sheet.row.holdings[0]?.serialFrom ?? '',
          }}
          onClose={closeSheet}
        />
      ) : null}
    </div>
  );
}
