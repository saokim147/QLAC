import { useState } from 'react';
import { IdCard, Plus } from 'lucide-react';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { FilterSelect } from '@/components/shared/filter-select';
import { ListPager } from '@/components/shared/list-pager';
import { StatusBadge } from '@/components/shared/status-badge';
import { StatusFooter } from '@/components/shared/status-footer';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useActionableCustodians, useActiveCustodianId, useAgentCustodians } from '@/hooks/auth';
import { useRetailAgents } from '@/hooks/custody';
import { useDebounced } from '@/hooks/use-debounced';
import { useTranslate } from '@/i18n/translate';
import { getCustodianShortLabel } from '@/reference-data';
import type { AgencyContract, RetailAgent } from '@/types/custody';
import { DEFAULT_PAGE_SIZE } from '@/utils/pagination';
import { AgentDialog } from './agent-dialog';
import { CONTRACT_STATUS_LABELS, describePeriod } from './agent-helpers';
import { ContractDialog } from './contract-dialog';
import { TerminateContractDialog } from './terminate-contract-dialog';

type OpenDialog =
  | { kind: 'agent'; agent: RetailAgent | null }
  | { kind: 'contract'; agent: RetailAgent }
  | { kind: 'terminate'; agent: RetailAgent; contract: AgencyContract };

const ALL = 'ALL';

export function AgentsPage() {
  const tr = useTranslate();
  const activeCustodianId = useActiveCustodianId();
  const manageableIds = useActionableCustodians('agents.manage').map((c) => c.id);
  const mayManageAgents = manageableIds.length > 0;
  const mayManage = (agent: RetailAgent) => manageableIds.includes(agent.managingCustodianId);
  const [searchInput, setSearchInput] = useState('');
  const [custodian, setCustodian] = useState(ALL);
  const [contractFilter, setContractFilter] = useState(ALL);
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const closeDialog = () => setDialog(null);

  const agentsQuery = useRetailAgents({
    page,
    pageSize: DEFAULT_PAGE_SIZE,
    search: useDebounced(searchInput.trim()) || undefined,
    managingCustodianId: custodian === ALL ? undefined : Number(custodian),
    hasActiveContract: contractFilter === ALL ? undefined : contractFilter === 'true',
  });
  const result = agentsQuery.data;

  const custodianItems = [
    { value: ALL, label: tr('Tất cả đơn vị') },
    ...useAgentCustodians().map((c) => ({ value: String(c.id), label: c.shortLabel })),
  ];
  const contractItems = [
    { value: ALL, label: tr('Tất cả hợp đồng') },
    { value: 'true', label: tr('Có hợp đồng hiệu lực') },
    { value: 'false', label: tr('Không có hợp đồng hiệu lực') },
  ];
  const filterBy = (setFilter: (value: string) => void) => (value: string) => {
    setFilter(value);
    setPage(1);
  };

  const renderContract = (agent: RetailAgent, contract: AgencyContract) => (
    <li key={contract.id} className="flex flex-wrap items-center gap-2">
      <strong className="font-mono">{contract.contractNumber}</strong>
      <span>{describePeriod(contract)}</span>
      <StatusBadge status={contract.status}>{tr(CONTRACT_STATUS_LABELS[contract.status])}</StatusBadge>
      {contract.terminatedOn ? (
        <span className="text-muted-foreground">
          {contract.terminatedOn}, {contract.terminatedBy}: {contract.terminationReason}
        </span>
      ) : null}
      {mayManage(agent) && !contract.terminatedOn && contract.status !== 'EXPIRED' ? (
        <Button size="xs" variant="ghost" onClick={() => setDialog({ kind: 'terminate', agent, contract })}>
          {tr('Chấm dứt')}
        </Button>
      ) : null}
    </li>
  );

  const renderGrid = () => {
    if (!result) return agentsQuery.isPending ? <Skeleton className="h-20 w-full" /> : null;
    if (result.items.length === 0) {
      return (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <IdCard />
            </EmptyMedia>
            <EmptyTitle>{tr('Không có đại lý phù hợp')}</EmptyTitle>
            <EmptyDescription>{tr('Thay đổi điều kiện lọc hoặc thêm đại lý mới.')}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      );
    }

    return (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{tr('Mã đại lý')}</TableHead>
            <TableHead>{tr('Tên đại lý')}</TableHead>
            <TableHead>{tr('Quản lý bởi')}</TableHead>
            <TableHead>{tr('Hợp đồng đại lý')}</TableHead>
            <TableHead className="text-right">{tr('Thao tác')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {result.items.map((agent) => (
            <TableRow key={agent.id} data-testid="agent-row">
              <TableCell className="font-mono text-xs font-semibold">{agent.code}</TableCell>
              <TableCell className="text-xs font-medium">{agent.name}</TableCell>
              <TableCell className="text-xs">{getCustodianShortLabel(agent.managingCustodianId)}</TableCell>
              <TableCell className="text-xs whitespace-normal">
                {agent.contracts.length > 0 ? (
                  <ul className="flex flex-col gap-1">{agent.contracts.map((c) => renderContract(agent, c))}</ul>
                ) : (
                  <span className="text-muted-foreground">{tr('Chưa có hợp đồng')}</span>
                )}
              </TableCell>
              <TableCell>
                {mayManage(agent) ? (
                  <div className="flex justify-end gap-1.5">
                    <Button size="xs" variant="outline" onClick={() => setDialog({ kind: 'contract', agent })}>
                      {tr('Thêm hợp đồng')}
                    </Button>
                    <Button size="xs" variant="outline" onClick={() => setDialog({ kind: 'agent', agent })}>
                      {tr('Sửa')}
                    </Button>
                  </div>
                ) : null}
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
        <h1 className="text-xl font-semibold tracking-tight">{tr('Đại lý & Hợp đồng')}</h1>
        {mayManageAgents ? (
          <Button onClick={() => setDialog({ kind: 'agent', agent: null })}>
            <Plus data-icon="inline-start" />
            {tr('Thêm đại lý')}
          </Button>
        ) : null}
      </div>

      <ApiErrorBanner error={agentsQuery.error} />

      <Card>
        <CardHeader className="flex flex-wrap items-center gap-2">
          <Input
            aria-label={tr('Tìm đại lý')}
            placeholder={tr('Mã, tên đại lý hoặc số hợp đồng...')}
            className="w-72"
            value={searchInput}
            onChange={(e) => filterBy(setSearchInput)(e.target.value)}
          />
          <FilterSelect
            label={tr('Lọc đơn vị quản lý đại lý')}
            items={custodianItems}
            value={custodian}
            onChange={filterBy(setCustodian)}
          />
          <FilterSelect
            label={tr('Lọc hợp đồng')}
            items={contractItems}
            value={contractFilter}
            onChange={filterBy(setContractFilter)}
          />
        </CardHeader>
        <CardContent>
          {renderGrid()}
          <StatusFooter
            left={tr('{count} đại lý', { count: result?.totalCount ?? 0 })}
            right={result ? <ListPager result={result} onPageChange={setPage} /> : null}
          />
        </CardContent>
      </Card>

      {dialog?.kind === 'agent' ? (
        <AgentDialog
          agent={dialog.agent}
          defaultCustodianId={manageableIds.includes(activeCustodianId) ? activeCustodianId : manageableIds[0]}
          onClose={closeDialog}
        />
      ) : null}
      {dialog?.kind === 'contract' ? <ContractDialog agent={dialog.agent} onClose={closeDialog} /> : null}
      {dialog?.kind === 'terminate' ? (
        <TerminateContractDialog agent={dialog.agent} contract={dialog.contract} onClose={closeDialog} />
      ) : null}
    </div>
  );
}
