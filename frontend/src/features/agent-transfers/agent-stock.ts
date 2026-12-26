import type { PlainMessageKey } from '@/i18n/translate';
import type { AgentRef, AgentTransferDirection, CustodianStock, SerialHolding } from '@/types/custody';

export const TRANSFER_DIRECTION_LABELS: Record<AgentTransferDirection, PlainMessageKey> = {
  TO_AGENT: 'Giao cho đại lý',
  FROM_AGENT: 'Nhận lại từ đại lý',
};

export interface FreeStock {
  totals: Map<number, number>;
  holdings: SerialHolding[];
}

export interface AgentStockRow {
  agent: AgentRef;
  templateId: number;
  quantity: number;
  holdings: SerialHolding[];
}

export function describeAgent(agent: Pick<AgentRef, 'code' | 'name'>): string {
  return `${agent.code} — ${agent.name}`;
}

export function getFreeStock(stock: CustodianStock | undefined, agentId: number | null): FreeStock {
  const holdings = (stock?.serialHoldings ?? []).filter((h) =>
    agentId === null ? h.status === 'AVAILABLE' : h.status === 'WITH_AGENT' && h.retailAgentId === agentId,
  );
  const quantities =
    agentId === null
      ? (stock?.quantityBalances ?? []).map((b) => [b.templateId, b.availableQuantity] as const)
      : (stock?.agentBalances ?? [])
          .filter((b) => b.retailAgentId === agentId)
          .map((b) => [b.templateId, b.heldQuantity] as const);

  const totals = new Map<number, number>();
  for (const [templateId, count] of [
    ...holdings.map((h) => [h.templateId, h.seqTo - h.seqFrom + 1] as const),
    ...quantities,
  ]) {
    if (count > 0) totals.set(templateId, (totals.get(templateId) ?? 0) + count);
  }
  return { totals, holdings };
}

export function listAgentStock(stock: CustodianStock | undefined): AgentStockRow[] {
  return (stock?.agents ?? []).flatMap((agent) => {
    const { totals, holdings } = getFreeStock(stock, agent.id);
    return [...totals].map(([templateId, quantity]) => ({
      agent,
      templateId,
      quantity,
      holdings: holdings.filter((h) => h.templateId === templateId),
    }));
  });
}

export function sumHeldByAgents(stock: CustodianStock | undefined, templateId: number): number {
  return (stock?.agentBalances ?? [])
    .filter((b) => b.templateId === templateId)
    .reduce((sum, b) => sum + b.heldQuantity, 0);
}
