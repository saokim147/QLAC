import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { ApiClientError } from '@/api/client';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { useCreateRole, useUpdateRole } from '@/hooks/admin';
import { useTranslate } from '@/i18n/translate';
import { roleFormSchema, type RoleFormValues } from '@/schema/roleFormSchema';
import type { Role } from '@/types/admin';
import { PERMISSIONS } from '@/types/permissions';
import { applyServerFieldErrors } from '@/utils/form-errors';
import { PERMISSION_LABELS } from './permission-labels';

interface RoleDialogProps {
  role: Role | null;
  onClose: () => void;
}

export function RoleDialog({ role, onClose }: RoleDialogProps) {
  const tr = useTranslate();
  const createMutation = useCreateRole();
  const updateMutation = useUpdateRole();
  const mutation = role ? updateMutation : createMutation;
  const form = useForm<RoleFormValues>({
    resolver: zodResolver(roleFormSchema),
    defaultValues: {
      name: role?.name ?? '',
      label: role?.label ?? '',
      permissions: role?.permissions ?? [],
    },
  });
  const errors = form.formState.errors;

  const handleValidSubmit = async ({ name, label, permissions }: RoleFormValues) => {
    try {
      if (role) {
        await updateMutation.mutateAsync({ name, payload: { label, permissions, version: role.version } });
      } else {
        await createMutation.mutateAsync({ name, label, permissions });
      }
      toast.success(tr('Đã lưu vai trò {label}.', { label }));
      onClose();
    } catch (err) {
      if (err instanceof ApiClientError) applyServerFieldErrors(form.setError, err.fieldErrors);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{role ? tr('Sửa vai trò {name}', { name: role.name }) : tr('Thêm vai trò')}</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit(handleValidSubmit)} noValidate className="flex flex-col gap-4">
          <ApiErrorBanner error={mutation.error} />
          <Field data-invalid={Boolean(errors.name) || undefined}>
            <FieldLabel htmlFor="role-name">{tr('Mã vai trò')} *</FieldLabel>
            <Input
              id="role-name"
              {...form.register('name')}
              readOnly={role !== null}
              aria-invalid={Boolean(errors.name) || undefined}
              placeholder="stock_clerk"
            />
            {errors.name ? <FieldError>{errors.name.message}</FieldError> : null}
          </Field>
          <Field data-invalid={Boolean(errors.label) || undefined}>
            <FieldLabel htmlFor="role-label">{tr('Tên vai trò')} *</FieldLabel>
            <Input id="role-label" {...form.register('label')} aria-invalid={Boolean(errors.label) || undefined} />
            {errors.label ? <FieldError>{errors.label.message}</FieldError> : null}
          </Field>
          <Controller
            control={form.control}
            name="permissions"
            render={({ field }) => (
              <fieldset className="flex flex-col gap-2 rounded-lg border p-3">
                <legend className="px-1 text-sm font-medium">{tr('Quyền')}</legend>
                {PERMISSIONS.map((permission) => (
                  <label key={permission} className="flex cursor-pointer items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="size-4 accent-primary"
                      checked={field.value.includes(permission)}
                      onChange={(e) =>
                        field.onChange(
                          PERMISSIONS.filter((p) => (p === permission ? e.target.checked : field.value.includes(p))),
                        )
                      }
                    />
                    {tr(PERMISSION_LABELS[permission])}
                  </label>
                ))}
              </fieldset>
            )}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {tr('Hủy')}
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? <Spinner data-icon="inline-start" /> : null}
              {tr('Lưu vai trò|one')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
