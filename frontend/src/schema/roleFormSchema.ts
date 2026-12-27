import { z } from 'zod';
import { messageKey } from '@/i18n/translate';
import { PERMISSIONS, REACHES, type PermissionGrant } from '@/types/permissions';
import { requiredText } from './form-field';

export const NOT_GRANTED = 'NONE';

export const roleFormSchema = z.object({
  name: z.string().regex(/^[a-z][a-z0-9_]{2,49}$/, {
    message: messageKey('Dùng 3–50 chữ thường không dấu, số hoặc dấu gạch dưới, bắt đầu bằng chữ.'),
  }),
  label: requiredText('Vui lòng nhập tên vai trò.').max(100, { message: messageKey('Tên vai trò tối đa 100 ký tự.') }),
  reaches: z.record(z.enum(PERMISSIONS), z.enum([NOT_GRANTED, ...REACHES])),
});

export type RoleFormValues = z.infer<typeof roleFormSchema>;

export function toReaches(grants: readonly PermissionGrant[]): RoleFormValues['reaches'] {
  const held = new Map(grants.map((grant) => [grant.permission, grant.reach]));
  return Object.fromEntries(
    PERMISSIONS.map((permission) => [permission, held.get(permission) ?? NOT_GRANTED]),
  ) as RoleFormValues['reaches'];
}

export function toGrants(reaches: RoleFormValues['reaches']): PermissionGrant[] {
  return PERMISSIONS.flatMap((permission) => {
    const reach = reaches[permission];
    return reach === undefined || reach === NOT_GRANTED ? [] : [{ permission, reach }];
  });
}
