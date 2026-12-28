import { useState } from 'react';
import { Save } from 'lucide-react';
import { toast } from 'sonner';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { FilterSelect } from '@/components/shared/filter-select';
import { Button } from '@/components/ui/button';
import { useAssignUserCustodian } from '@/hooks/admin';
import { useTranslate } from '@/i18n/translate';
import { CUSTODIANS } from '@/reference-data';
import type { UserDetail } from '@/types/admin';
import { getAssignedCustodianId, NO_CUSTODIAN_LABEL } from './user-labels';

const NONE = 'NONE';

export function UserCustodianEditor({ user }: { user: UserDetail }) {
  const tr = useTranslate();
  const saved = String(getAssignedCustodianId(user) ?? NONE);
  const [selected, setSelected] = useState(saved);
  const assign = useAssignUserCustodian();
  const items = [
    { value: NONE, label: tr(NO_CUSTODIAN_LABEL) },
    ...CUSTODIANS.map((c) => ({ value: String(c.id), label: c.shortLabel })),
  ];

  const save = () =>
    assign.mutate(
      { id: user.id, custodianId: selected === NONE ? null : Number(selected) },
      {
        onSuccess: () => {
          toast.success(tr('Đã cập nhật đơn vị cho {username}.', { username: user.username }));
        },
      },
    );

  return (
    <section className="flex flex-col gap-3 rounded-2xl border p-3" data-testid="user-custodian-editor">
      <h3 className="text-sm font-medium">{tr('Gán đơn vị')}</h3>
      <ApiErrorBanner error={assign.error} />
      <div className="flex items-center justify-between gap-2">
        <FilterSelect label={tr('Đơn vị của người dùng')} items={items} value={selected} onChange={setSelected} />
        <Button onClick={save} disabled={selected === saved || assign.isPending} data-testid="save-user-custodian-button">
          <Save data-icon="inline-start" />
          {tr('Lưu đơn vị')}
        </Button>
      </div>
    </section>
  );
}
