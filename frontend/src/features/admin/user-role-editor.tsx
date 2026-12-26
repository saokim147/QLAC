import { useState } from 'react';
import { Save } from 'lucide-react';
import { toast } from 'sonner';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { Button } from '@/components/ui/button';
import { useAssignUserRoles } from '@/hooks/admin';
import { useTranslate } from '@/i18n/translate';
import type { Role, UserDetail } from '@/types/admin';
import { getPermissionLabel } from './permission-labels';
import { getRoleLabel } from './user-labels';

function sameRoles(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((role) => b.includes(role));
}

export function UserRoleEditor({ user, roles }: { user: UserDetail; roles: readonly Role[] }) {
  const tr = useTranslate();
  const assignable = roles.map((role) => role.name);
  const saved = assignable.filter((role) => user.roles.includes(role));
  const [selected, setSelected] = useState<string[]>(saved);
  const assign = useAssignUserRoles();
  const dirty = !sameRoles(selected, saved);

  const toggle = (role: string, checked: boolean) => {
    setSelected((current) =>
      checked ? assignable.filter((r) => r === role || current.includes(r)) : current.filter((r) => r !== role),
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
      <h3 className="text-sm font-medium">{tr('Gán vai trò')}</h3>

      <ApiErrorBanner error={assign.error} />

      <fieldset className="flex flex-col gap-2" disabled={assign.isPending}>
        <legend className="sr-only">{tr('Vai trò nghiệp vụ')}</legend>
        {roles.map((role) => (
          <label key={role.name} className="flex cursor-pointer items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-primary"
              checked={selected.includes(role.name)}
              onChange={(e) => toggle(role.name, e.target.checked)}
              data-testid={`role-checkbox-${role.name}`}
            />
            <span>
              <span className="font-medium">{getRoleLabel(role.name, roles)}</span>
              <span className="block text-xs text-muted-foreground">
                {role.permissions.map((grant) => getPermissionLabel(grant.permission)).join(', ')}
              </span>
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
