import { useState } from 'react';
import { Save } from 'lucide-react';
import { toast } from 'sonner';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { Button } from '@/components/ui/button';
import { useAssignUserRoles } from '@/hooks/admin';
import type { AssignableRole, UserDetail } from '@/types/admin';
import { ASSIGNABLE_ROLES, ROLE_LABELS } from './user-labels';
import { useTranslate, type PlainMessageKey } from '@/i18n/translate';

const ROLE_HINTS: Record<AssignableRole, PlainMessageKey> = {
  catalog_editor: 'Tạo và chỉnh sửa mẫu ấn chỉ, lô in.',
  custody_operator: 'Nhập kho, cấp phát và xác nhận ấn chỉ.',
};

function sameRoles(a: readonly AssignableRole[], b: readonly AssignableRole[]): boolean {
  return a.length === b.length && a.every((role) => b.includes(role));
}

export function UserRoleEditor({ user }: { user: UserDetail }) {
  const tr = useTranslate();
  const saved = ASSIGNABLE_ROLES.filter((role) => user.roles.includes(role));
  const [selected, setSelected] = useState<AssignableRole[]>(saved);
  const assign = useAssignUserRoles();
  const dirty = !sameRoles(selected, saved);

  const toggle = (role: AssignableRole, checked: boolean) => {
    setSelected((current) =>
      checked ? ASSIGNABLE_ROLES.filter((r) => r === role || current.includes(r)) : current.filter((r) => r !== role),
    );
  };

  const save = () => {
    assign.mutate(
      { id: user.id, roles: selected },
      {
        onSuccess: () => {
          toast.success(tr('Đã cập nhật vai trò cho {username}.', { username: user.username }));
        },
      },
    );
  };

  return (
    <section className="flex flex-col gap-3 rounded-md border p-3" data-testid="user-role-editor">
      <div>
        <h3 className="text-sm font-medium">{tr('Gán vai trò')}</h3>
        <p className="text-xs text-muted-foreground">
          {tr('Chọn vai trò nghiệp vụ cho tài khoản. Vai trò quản trị không thể gán tại đây.')}
        </p>
      </div>

      <ApiErrorBanner error={assign.error} />

      <fieldset className="flex flex-col gap-2" disabled={assign.isPending}>
        <legend className="sr-only">{tr('Vai trò nghiệp vụ')}</legend>
        {ASSIGNABLE_ROLES.map((role) => (
          <label key={role} className="flex cursor-pointer items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-primary"
              checked={selected.includes(role)}
              onChange={(e) => toggle(role, e.target.checked)}
              data-testid={`role-checkbox-${role}`}
            />
            <span>
              <span className="font-medium">{tr(ROLE_LABELS[role])}</span>
              <span className="block text-xs text-muted-foreground">{tr(ROLE_HINTS[role])}</span>
            </span>
          </label>
        ))}
      </fieldset>

      {user.roles.includes('admin') ? (
        <p className="text-xs text-muted-foreground">
          {tr('Tài khoản đang giữ vai trò Quản trị; vai trò này được giữ nguyên khi lưu.')}
        </p>
      ) : null}

      <div className="flex justify-end">
        <Button onClick={save} disabled={!dirty || assign.isPending} data-testid="save-user-roles-button">
          <Save data-icon="inline-start" />
          {tr('Lưu vai trò')}
        </Button>
      </div>
    </section>
  );
}
