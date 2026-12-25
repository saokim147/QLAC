import { Button } from '@/components/ui/button';
import { useRetailAgents } from '@/hooks/custody';
import { useDebounced } from '@/hooks/use-debounced';
import { useTranslate } from '@/i18n/translate';
import { cn } from '@/utils/cn';
import { findAgentByCode } from './agent-helpers';

const SUGGESTION_COUNT = 5;
const WARNING = 'text-amber-700 dark:text-amber-300';

interface AgentCodeHintProps {
  code: string;
  onPick?: (code: string) => void;
}

export function AgentCodeHint({ code, onPick }: AgentCodeHintProps) {
  const tr = useTranslate();
  const typed = code.trim();
  const search = useDebounced(typed);
  const query = useRetailAgents({ search, pageSize: SUGGESTION_COUNT }, search !== '');

  if (typed === '' || search !== typed || !query.data || query.isPlaceholderData) return null;

  const agent = findAgentByCode(query.data.items, typed);
  if (agent) {
    const contract = agent.contracts.find((c) => c.status === 'ACTIVE');
    return (
      <p data-testid="agent-hint" className={cn('text-xs', contract ? 'text-muted-foreground' : WARNING)}>
        <strong>{agent.name}</strong>.{' '}
        {contract
          ? tr('Hợp đồng {contract} còn hiệu lực', { contract: contract.contractNumber })
          : tr('Chưa có hợp đồng còn hiệu lực. Kiểm tra trước khi cấp ấn chỉ.')}
      </p>
    );
  }

  if (onPick && query.data.items.length > 0) {
    return (
      <div data-testid="agent-hint" className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
        {tr('Chọn đại lý:')}
        {query.data.items.map((item) => (
          <Button key={item.id} type="button" size="xs" variant="outline" onClick={() => onPick(item.code)}>
            {item.code} — {item.name}
          </Button>
        ))}
      </div>
    );
  }

  return (
    <p data-testid="agent-hint" className={cn('text-xs', WARNING)}>
      {tr('Không có đại lý này trong danh mục. Kiểm tra lại mã trước khi cấp ấn chỉ.')}
    </p>
  );
}
