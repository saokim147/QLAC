import { useState } from 'react';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { ListPager } from '@/components/shared/list-pager';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAccessChanges } from '@/hooks/admin';
import { translateIfKnown, useTranslate, type PlainMessageKey } from '@/i18n/translate';
import type { AccessChange, AccessChangeKind, Role } from '@/types/admin';
import { formatDateTime } from '@/utils/format';
import { describeRecordedGrant } from './permission-labels';
import { getRoleLabel } from './user-labels';

const KIND_LABELS: Record<AccessChangeKind, PlainMessageKey> = {
  ROLE_CREATED: 'Thêm vai trò',
  ROLE_UPDATED: 'Sửa vai trò',
  ROLE_DELETED: 'Xóa vai trò',
  USER_ROLES_SET: 'Gán vai trò',
};

interface ChangeSideProps {
  change: AccessChange;
  side: 'before' | 'after';
  roles: readonly Role[];
}

function ChangeSide({ change, side, roles }: ChangeSideProps) {
  const label = side === 'before' ? change.labelBefore : change.labelAfter;
  const entries = side === 'before' ? change.entriesBefore : change.entriesAfter;
  const describe = change.kind === 'USER_ROLES_SET' ? (name: string) => getRoleLabel(name, roles) : describeRecordedGrant;
  return (
    <TableCell className="align-top whitespace-normal">
      {label ? <div className="font-medium">{translateIfKnown(label)}</div> : null}
      {entries.length > 0 ? entries.map((entry) => <div key={entry}>{describe(entry)}</div>) : '—'}
    </TableCell>
  );
}

export function AccessHistory({ roles }: { roles: readonly Role[] }) {
  const tr = useTranslate();
  const [page, setPage] = useState(1);
  const { data, error } = useAccessChanges(page);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{tr('Lịch sử thay đổi')}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <ApiErrorBanner error={error} />
        <Table data-testid="access-history">
          <TableHeader>
            <TableRow>
              <TableHead>{tr('Thời điểm')}</TableHead>
              <TableHead>{tr('Người thực hiện')}</TableHead>
              <TableHead>{tr('Thay đổi')}</TableHead>
              <TableHead>{tr('Trước')}</TableHead>
              <TableHead>{tr('Sau')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data?.items.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="text-muted-foreground">
                  {tr('Chưa có thay đổi nào.')}
                </TableCell>
              </TableRow>
            ) : null}
            {data?.items.map((change) => (
              <TableRow key={change.id} data-testid="access-change-row">
                <TableCell className="align-top">{formatDateTime(change.changedAt)}</TableCell>
                <TableCell className="align-top">{change.changedBy}</TableCell>
                <TableCell className="align-top">
                  <div>{tr(KIND_LABELS[change.kind])}</div>
                  <div className="text-muted-foreground">{change.subject}</div>
                </TableCell>
                <ChangeSide change={change} side="before" roles={roles} />
                <ChangeSide change={change} side="after" roles={roles} />
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {data ? <ListPager result={data} onPageChange={setPage} /> : null}
      </CardContent>
    </Card>
  );
}
