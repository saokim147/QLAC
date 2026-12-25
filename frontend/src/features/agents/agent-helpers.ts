import { translate, type PlainMessageKey } from '@/i18n/translate';
import type { AgencyContract, AgencyContractStatus, RetailAgent } from '@/types/custody';

export const CONTRACT_STATUS_LABELS: Record<AgencyContractStatus, PlainMessageKey> = {
  UPCOMING: 'Chưa hiệu lực',
  ACTIVE: 'Còn hiệu lực',
  EXPIRED: 'Hết hạn',
  TERMINATED: 'Đã chấm dứt',
};

export function describePeriod(contract: Pick<AgencyContract, 'startsOn' | 'endsOn'>): string {
  return `${contract.startsOn} → ${contract.endsOn ?? translate('không thời hạn')}`;
}

export function findAgentByCode(agents: readonly RetailAgent[], code: string): RetailAgent | undefined {
  return agents.find((agent) => agent.code === code.trim().toUpperCase());
}
