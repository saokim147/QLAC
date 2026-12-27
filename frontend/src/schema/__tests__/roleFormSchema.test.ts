import { describe, expect, it } from 'vitest';
import { roleFormSchema, toGrants, toReaches } from '@/schema/roleFormSchema';
import type { PermissionGrant } from '@/types/permissions';

describe('role form', () => {
  it('keeps the reach of every permission a role holds and leaves out the rest', () => {
    const grants: PermissionGrant[] = [
      { permission: 'catalog.write', reach: 'ALL' },
      { permission: 'stock.receive', reach: 'BELOW' },
    ];
    const form = roleFormSchema.parse({ name: 'stock_clerk', label: ' Thủ kho ', reaches: toReaches(grants) });

    expect(form.label).toBe('Thủ kho');
    expect(form.reaches['stock.recall']).toBe('NONE');
    expect(toGrants(form.reaches)).toEqual(grants);
  });

  it('refuses a role code Keycloak or the server would not accept', () => {
    for (const name of ['ab', 'Kho', 'thủ_kho', '1kho', 'kho-1']) {
      const result = roleFormSchema.safeParse({ name, label: 'Kho', reaches: toReaches([]) });
      expect(result.error?.issues.map((issue) => issue.path[0]), name).toEqual(['name']);
    }
  });
});
