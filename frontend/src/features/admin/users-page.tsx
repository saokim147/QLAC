import { useEffect, useState } from 'react';
import { RotateCcw, ShieldAlert, Users } from 'lucide-react';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { StatusBadge } from '@/components/shared/status-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useUsers } from '@/hooks/admin';
import { useCurrentUser } from '@/hooks/auth';
import { getCustodianShortLabel } from '@/reference-data';
import type { QlacRole, UserListQuery } from '@/types/admin';
import { cn } from '@/utils/cn';
import { buildPageNumbers } from '@/utils/pagination';
import { UserDetailSheet } from './user-detail-sheet';
import { formatFullName, NO_ROLE_LABEL, ROLE_LABELS } from './user-labels';

const ALL = 'ALL';
const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 300;

const roleItems = [
  { value: ALL, label: 'Tất cả vai trò' },
  ...(Object.keys(ROLE_LABELS) as QlacRole[]).map((role) => ({ value: role, label: ROLE_LABELS[role] })),
];

const statusItems = [
  { value: ALL, label: 'Tất cả trạng thái' },
  { value: 'true', label: 'Đang hoạt động' },
  { value: 'false', label: 'Đã khóa' },
];

/** Admin-only list of every Keycloak user, with search, role and status filters. */
export function UsersPage() {
  const { data: currentUser } = useCurrentUser();
  const isAdmin = currentUser?.isAdmin ?? false;

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [role, setRole] = useState<string>(ALL);
  const [status, setStatus] = useState<string>(ALL);
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const query: UserListQuery = {
    page,
    pageSize: PAGE_SIZE,
    search: search || undefined,
    role: role === ALL ? undefined : (role as QlacRole),
    enabled: status === ALL ? undefined : status === 'true',
  };
  const usersQuery = useUsers(query, isAdmin);
  const result = usersQuery.data ?? null;

  if (!isAdmin) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <ShieldAlert />
          </EmptyMedia>
          <EmptyTitle>Không có quyền truy cập</EmptyTitle>
          <EmptyDescription>Chỉ tài khoản quản trị hệ thống mới xem được danh sách người dùng.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  const pageNumbers = result ? buildPageNumbers(result.page, result.totalPages) : [];
  const goToPage = (next: number) => {
    if (!result || next < 1 || next > result.totalPages) return;
    setPage(next);
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Quản lý người dùng</h1>
        <p className="text-sm text-muted-foreground">
          Danh sách tài khoản trên Keycloak, vai trò và đơn vị mặc định. Nhấp vào một dòng để
          xem chi tiết.
        </p>
      </div>

      <ApiErrorBanner error={usersQuery.error} />

      <Card>
        <CardHeader>
          <CardTitle>Bộ lọc tìm kiếm</CardTitle>
          <CardDescription>Tìm theo tên đăng nhập, email hoặc họ tên; lọc theo vai trò và trạng thái.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <Input
              aria-label="Tìm người dùng"
              placeholder="Tên đăng nhập / Email / Họ tên..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
            <Select
              items={roleItems}
              value={role}
              onValueChange={(v) => {
                setRole(v ?? ALL);
                setPage(1);
              }}
            >
              <SelectTrigger aria-label="Lọc vai trò" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectGroup>
                  {roleItems.map((i) => (
                    <SelectItem key={i.value} value={i.value}>
                      {i.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            <Select
              items={statusItems}
              value={status}
              onValueChange={(v) => {
                setStatus(v ?? ALL);
                setPage(1);
              }}
            >
              <SelectTrigger aria-label="Lọc trạng thái" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectGroup>
                  {statusItems.map((i) => (
                    <SelectItem key={i.value} value={i.value}>
                      {i.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              onClick={() => {
                setSearchInput('');
                setRole(ALL);
                setStatus(ALL);
                setPage(1);
              }}
            >
              <RotateCcw data-icon="inline-start" />
              Tìm mới
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-4">
          <div
            aria-busy={usersQuery.isFetching}
            className={cn('flex flex-col gap-4', usersQuery.isFetching && 'opacity-60 transition-opacity')}
          >
            {result === null ? (
              usersQuery.isPending ? (
                <div className="flex flex-col gap-2">
                  <Skeleton className="h-9 w-full" />
                  <Skeleton className="h-9 w-full" />
                  <Skeleton className="h-9 w-full" />
                </div>
              ) : null
            ) : result.items.length === 0 ? (
              <Empty>
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <Users />
                  </EmptyMedia>
                  <EmptyTitle>Không có người dùng phù hợp</EmptyTitle>
                  <EmptyDescription>Thay đổi điều kiện lọc để xem thêm người dùng.</EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Tên đăng nhập</TableHead>
                      <TableHead>Họ tên</TableHead>
                      <TableHead>Email</TableHead>
                      <TableHead>Vai trò</TableHead>
                      <TableHead>Đơn vị mặc định</TableHead>
                      <TableHead>Phân quyền</TableHead>
                      <TableHead>Trạng thái</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {result.items.map((user) => (
                      <TableRow
                        key={user.id}
                        onClick={() => setSelectedId(user.id)}
                        className="cursor-pointer"
                        data-testid="user-row"
                      >
                        <TableCell className="font-medium">{user.username}</TableCell>
                        <TableCell>{formatFullName(user)}</TableCell>
                        <TableCell className="text-muted-foreground">{user.email ?? '—'}</TableCell>
                        <TableCell data-testid="user-row-roles">
                          <span className="flex flex-wrap gap-1">
                            {user.roles.length > 0
                              ? user.roles.map((r) => (
                                  <Badge key={r} variant={r === 'admin' ? 'default' : 'outline'}>
                                    {ROLE_LABELS[r] ?? r}
                                  </Badge>
                                ))
                              : <span className="text-muted-foreground">{NO_ROLE_LABEL}</span>}
                          </span>
                        </TableCell>
                        <TableCell>{getCustodianShortLabel(user.primaryCustodianId)}</TableCell>
                        <TableCell>
                          <StatusBadge status={user.isOnboarded ? 'ONBOARDED' : 'NOT_ONBOARDED'}>
                            {user.isOnboarded ? 'Đã phân quyền' : 'Chưa phân quyền'}
                          </StatusBadge>
                        </TableCell>
                        <TableCell>
                          <StatusBadge status={user.enabled ? 'ENABLED' : 'LOCKED'}>
                            {user.enabled ? 'Hoạt động' : 'Đã khóa'}
                          </StatusBadge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-sm text-muted-foreground">
                    {result.totalCount} người dùng • Trang {result.page} / {Math.max(result.totalPages, 1)}
                  </span>
                  {result.totalPages > 1 ? (
                    <Pagination aria-label="Chọn trang">
                      <PaginationContent>
                        <PaginationItem>
                          <PaginationPrevious
                            text="Trước"
                            aria-label="Trang trước"
                            className={cn(!result.hasPreviousPage && 'pointer-events-none opacity-50')}
                            aria-disabled={!result.hasPreviousPage}
                            onClick={() => goToPage(result.page - 1)}
                          />
                        </PaginationItem>
                        {pageNumbers.map((number, index) =>
                          number === 'ellipsis' ? (
                            <PaginationItem key={`ellipsis-${index}`}>
                              <PaginationEllipsis />
                            </PaginationItem>
                          ) : (
                            <PaginationItem key={number}>
                              <PaginationLink isActive={number === result.page} onClick={() => goToPage(number)}>
                                {number}
                              </PaginationLink>
                            </PaginationItem>
                          ),
                        )}
                        <PaginationItem>
                          <PaginationNext
                            text="Sau"
                            aria-label="Trang sau"
                            className={cn(!result.hasNextPage && 'pointer-events-none opacity-50')}
                            aria-disabled={!result.hasNextPage}
                            onClick={() => goToPage(result.page + 1)}
                          />
                        </PaginationItem>
                      </PaginationContent>
                    </Pagination>
                  ) : null}
                </div>
              </>
            )}
          </div>
        </CardContent>
      </Card>

      <UserDetailSheet
        userId={selectedId}
        onOpenChange={(open) => {
          if (!open) setSelectedId(null);
        }}
      />
    </div>
  );
}
