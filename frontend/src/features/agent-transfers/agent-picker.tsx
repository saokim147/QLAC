import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useRetailAgents } from '@/hooks/custody';
import { useDebounced } from '@/hooks/use-debounced';
import { useTranslate } from '@/i18n/translate';
import type { AgentRef } from '@/types/custody';
import { describeAgent } from './agent-stock';

const SUGGESTION_COUNT = 5;

interface AgentPickerProps {
  id: string;
  custodianId: number;
  value: AgentRef | null;
  invalid: boolean;
  onChange: (agent: AgentRef | null) => void;
}

export function AgentPicker({ id, custodianId, value, invalid, onChange }: AgentPickerProps) {
  const tr = useTranslate();
  const [text, setText] = useState('');
  const query = useRetailAgents(
    {
      search: useDebounced(text.trim()) || undefined,
      pageSize: SUGGESTION_COUNT,
      managingCustodianId: custodianId,
      includeUnitsBelow: false,
      hasActiveContract: true,
    },
    value === null,
  );

  if (value) {
    return (
      <div className="flex min-h-8 items-center gap-2 text-sm">
        <span data-testid="picked-agent" className="font-medium">
          {describeAgent(value)}
        </span>
        <Button type="button" size="xs" variant="outline" onClick={() => onChange(null)}>
          {tr('Đổi đại lý')}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <Input
        id={id}
        placeholder={tr('Mã, tên đại lý hoặc số hợp đồng...')}
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-invalid={invalid || undefined}
      />
      {query.data?.items.length === 0 ? (
        <p className="text-xs text-muted-foreground">{tr('Không có đại lý phù hợp còn hợp đồng hiệu lực.')}</p>
      ) : null}
      <div className="flex flex-wrap gap-1">
        {query.data?.items.map((agent) => (
          <Button key={agent.id} type="button" size="xs" variant="outline" onClick={() => onChange(agent)}>
            {describeAgent(agent)}
          </Button>
        ))}
      </div>
    </div>
  );
}
