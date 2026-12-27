import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useDeleteRole, useRoles } from '@/hooks/admin';
import { translateIfKnown, useTranslate } from '@/i18n/translate';
import type { Role } from '@/types/admin';
import { PERMISSIONS, type Reach } from '@/types/permissions';
import { cn } from '@/utils/cn';
import { AccessHistory } from './access-history';
import { AdminOnly } from './admin-only';
import { PERMISSION_LABELS, REACH_LABELS } from './permission-labels';
import { RoleDialog } from './role-dialog';

function DeleteRoleDialog({ role, onClose }: { role: Role; onClose: () => void }) {
  const tr = useTranslate();
  const deletion = useDeleteRole();
  const label = translateIfKnown(role.label);
  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{tr('Xóa vai trò {label}?', { label })}</AlertDialogTitle>
          <AlertDialogDescription>{tr('Không thể hoàn tác.')}</AlertDialogDescription>
        </AlertDialogHeader>
        <ApiErrorBanner error={deletion.error} />
        <AlertDialogFooter>
          <AlertDialogCancel>{tr('Hủy')}</AlertDialogCancel>
          <Button
            variant="destructive"
            disabled={deletion.isPending}
            onClick={() =>
              deletion.mutate(role, {
                onSuccess: () => {
                  toast.success(tr('Đã xóa vai trò {label}.', { label }));
                  onClose();
                },
              })
            }
          >
            {tr('Xóa vai trò')}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function RolesContent() {
  const tr = useTranslate();
  const { data: roles, error } = useRoles();
  const [editing, setEditing] = useState<Role | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Role | null>(null);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold tracking-tight">{tr('Vai trò & Quyền')}</h1>
        <Button onClick={() => setEditing('new')}>
          <Plus data-icon="inline-start" />
          {tr('Thêm vai trò')}
        </Button>
      </div>
      <ApiErrorBanner error={error} />
      <Card>
        <CardContent className="pt-4">
          {roles ? (
            <Table data-testid="role-matrix">
              <TableHeader>
                <TableRow>
                  <TableHead>{tr('Quyền')}</TableHead>
                  <TableHead className="text-center">{tr('Quản trị')}</TableHead>
                  {roles.map((role) => {
                    const label = translateIfKnown(role.label);
                    return (
                      <TableHead key={role.name} className="h-auto py-2 text-center">
                        <div>{label}</div>
                        <div className="font-mono text-xs font-normal text-muted-foreground">{role.name}</div>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={tr('Sửa vai trò {name}', { name: role.name })}
                          onClick={() => setEditing(role)}
                        >
                          <Pencil />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={tr('Xóa vai trò {name}', { name: role.name })}
                          onClick={() => setDeleting(role)}
                        >
                          <Trash2 />
                        </Button>
                      </TableHead>
                    );
                  })}
                </TableRow>
              </TableHeader>
              <TableBody>
                {PERMISSIONS.map((permission) => (
                  <TableRow key={permission}>
                    <TableCell>{tr(PERMISSION_LABELS[permission])}</TableCell>
                    <GrantCell reach="ALL" />
                    {roles.map((role) => (
                      <GrantCell
                        key={role.name}
                        reach={role.permissions.find((grant) => grant.permission === permission)?.reach}
                        testId={`grant-${role.name}-${permission}`}
                      />
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : error ? null : (
            <Skeleton className="h-64 w-full" />
          )}
        </CardContent>
      </Card>
      <AccessHistory roles={roles ?? []} />
      {editing ? <RoleDialog role={editing === 'new' ? null : editing} onClose={() => setEditing(null)} /> : null}
      {deleting ? <DeleteRoleDialog role={deleting} onClose={() => setDeleting(null)} /> : null}
    </div>
  );
}

function GrantCell({ reach, testId }: { reach?: Reach; testId?: string }) {
  const tr = useTranslate();
  return (
    <TableCell className={cn('text-center', !reach && 'text-muted-foreground')} data-testid={testId}>
      {reach ? tr(REACH_LABELS[reach]) : '—'}
    </TableCell>
  );
}

export function RolesPage() {
  return (
    <AdminOnly>
      <RolesContent />
    </AdminOnly>
  );
}
