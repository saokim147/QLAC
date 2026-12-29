import type { ReactNode } from 'react';
import {
  type Icon,
  ChartBarIcon,
  ClipboardTextIcon,
  FileTextIcon,
  HandshakeIcon,
  IdentificationCardIcon,
  KeyReturnIcon,
  PackageIcon,
  PrinterIcon,
  SealCheckIcon,
  ShieldCheckIcon,
  TruckIcon,
  WarningIcon,
  UsersIcon,
  WarehouseIcon,
} from '@phosphor-icons/react';
import {
  Building2,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  User,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useTranslate } from '@/i18n/translate';
import {
  getSelectableCustodianIds,
  useActiveCustodianId,
  useCurrentUser,
  useLogout,
} from '@/hooks/auth';
import { useLossReports, usePendingAllocationCount, usePendingRecalls, usePendingRequests } from '@/hooks/custody';
import { CUSTODIANS, getCustodianShortLabel, HEADQUARTERS_ID } from '@/reference-data';
import { useLayoutStore } from '@/stores/layout-store';
import { useWorkspaceStore } from '@/stores/workspace-store';
import { PERMISSIONS } from '@/types/permissions';
import { cn } from '@/utils/cn';
import { LanguageSwitch } from '@/components/shared/language-switch';
import { ThemeSwitch } from '@/components/shared/theme-switch';
import { formatTime } from '@/utils/format';

export type AppRoute =
  | 'stock'
  | 'receipts'
  | 'allocation-requests'
  | 'allocations'
  | 'recalls'
  | 'loss-reports'
  | 'agent-transfers'
  | 'temporary-declarations'
  | 'usage-report'
  | 'agents'
  | 'templates'
  | 'print-batches'
  | 'admin-users'
  | 'admin-roles';

interface AppShellProps {
  route: AppRoute;
  onNavigate: (route: AppRoute) => void;
  children: ReactNode;
}

interface NavItem {
  route: AppRoute;
  label: string;
  icon: Icon;
  badgeCount?: number;
  badgeTestId?: string;
}

interface NavSectionProps {
  title: string;
  items: NavItem[];
  route: AppRoute;
  onNavigate: (route: AppRoute) => void;
}

function NavSection({ title, items, route, onNavigate }: NavSectionProps) {
  return (
    <div className="flex flex-col gap-1">
      <div className="px-2 pb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {title}
      </div>
      {items.map((item) => {
        const ItemIcon = item.icon;
        const active = route === item.route;
        return (
          <a
            key={item.route}
            href={`#/${item.route}`}
            onClick={(e) => {
              e.preventDefault();
              onNavigate(item.route);
            }}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex items-center justify-between gap-2 rounded-md px-2.5 py-2 text-sm font-medium transition-colors',
              active
                ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                : 'text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground',
            )}
          >
            <span className="flex items-center gap-2 truncate">
              <ItemIcon weight="fill" className="size-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </span>
            {item.badgeCount != null && item.badgeCount > 0 ? (
              <Badge
                variant="destructive"
                data-testid={item.badgeTestId}
                className="px-1.5 py-0 text-xs"
              >
                {item.badgeCount}
              </Badge>
            ) : null}
          </a>
        );
      })}
    </div>
  );
}

export function AppShell({ route, onNavigate, children }: AppShellProps) {
  const tr = useTranslate();
  const { data: user } = useCurrentUser();
  const logoutMutation = useLogout();
  const activeCustodianId = useActiveCustodianId();
  const selectCustodian = useWorkspaceStore((s) => s.selectCustodian);
  const isSidebarHidden = useLayoutStore((s) => s.isSidebarHidden);
  const toggleSidebar = useLayoutStore((s) => s.toggleSidebar);

  const selectableCustodianIds = getSelectableCustodianIds(user);
  const activeUser = user?.username ?? '';
  const canEditCatalog = user?.permissions['catalog.write'] !== undefined;
  const canOperateCustody = PERMISSIONS.some(
    (permission) =>
      permission !== 'catalog.write' && permission !== 'stock.view' && user?.permissions[permission] !== undefined,
  );
  const isAdmin = user?.isAdmin ?? false;
  const accessTokenExpiresAt = user?.accessTokenExpiresAt ?? null;
  const refreshTokenExpiresAt = user?.refreshTokenExpiresAt ?? null;

  const { data: pendingConfirmCount } = usePendingAllocationCount(activeCustodianId);
  const { data: pendingRequests } = usePendingRequests(activeCustodianId);
  const { data: pendingRecalls } = usePendingRecalls(activeCustodianId);
  const mayApproveLoss = user?.permissions['loss.approve']?.includes(activeCustodianId) ?? false;
  const { data: pendingLossReports } = useLossReports(
    { approverCustodianId: activeCustodianId, status: 'PENDING' },
    mayApproveLoss,
  );

  const custodianItems = CUSTODIANS.filter((c) => selectableCustodianIds.includes(c.id)).map((c) => ({
    value: String(c.id),
    label: c.shortLabel,
  }));

  const custodyItems: NavItem[] = [
    { route: 'stock', label: tr('Tồn kho'), icon: WarehouseIcon },
    { route: 'receipts', label: tr('Nhập kho|nav'), icon: PackageIcon },
    {
      route: 'allocation-requests',
      label: activeCustodianId === HEADQUARTERS_ID ? tr('Duyệt đề nghị') : tr('Đề nghị cấp'),
      icon: ClipboardTextIcon,
      badgeCount: pendingRequests?.length,
      badgeTestId: 'pending-request-badge',
    },
    {
      route: 'allocations',
      label: tr('Cấp phát|nav'),
      icon: TruckIcon,
      badgeCount: pendingConfirmCount,
      badgeTestId: 'pending-confirm-badge',
    },
    {
      route: 'recalls',
      label: tr('Thu hồi'),
      icon: KeyReturnIcon,
      badgeCount: pendingRecalls.length,
      badgeTestId: 'pending-recall-badge',
    },
    {
      route: 'loss-reports',
      label: tr('Mất, hỏng'),
      icon: WarningIcon,
      badgeCount: pendingLossReports?.length,
      badgeTestId: 'pending-loss-badge',
    },
    { route: 'agent-transfers', label: tr('Giao đại lý'), icon: HandshakeIcon },
    { route: 'temporary-declarations', label: tr('Khai báo phát sinh'), icon: SealCheckIcon },
    { route: 'usage-report', label: tr('Tình hình sử dụng'), icon: ChartBarIcon },
    { route: 'agents', label: tr('Đại lý & Hợp đồng'), icon: IdentificationCardIcon },
  ];

  const catalogItems: NavItem[] = [
    { route: 'templates', label: tr('Mẫu ấn chỉ|nav'), icon: FileTextIcon },
    { route: 'print-batches', label: tr('Lô in|nav'), icon: PrinterIcon },
  ];

  const adminItems: NavItem[] = [
    { route: 'admin-users', label: tr('Người dùng'), icon: UsersIcon },
    { route: 'admin-roles', label: tr('Vai trò & Quyền'), icon: ShieldCheckIcon },
  ];

  const sidebarToggleLabel = isSidebarHidden ? tr('Hiện menu') : tr('Ẩn menu');
  const SidebarToggleIcon = isSidebarHidden ? PanelLeftOpen : PanelLeftClose;

  return (
    <div className="flex min-h-screen w-full bg-muted/30 text-foreground">
      <aside
        id="app-sidebar"
        className={cn(
          'flex w-64 shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground print:hidden',
          isSidebarHidden && 'hidden',
        )}
      >
        <div className="flex items-center gap-2.5 px-4 py-4">
          <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-xs font-bold text-primary-foreground">
            QL
          </div>
          <div className="flex flex-col">
            <span className="text-sm font-semibold leading-tight">QLAC</span>
            <span className="text-xs text-muted-foreground">{tr('Quản lý Ấn chỉ Bảo hiểm')}</span>
          </div>
        </div>
        <Separator />
        <nav aria-label={tr('Điều hướng chính')} className="flex flex-1 flex-col gap-5 p-3">
          <NavSection title={tr('Ấn chỉ & Tồn kho')} items={custodyItems} route={route} onNavigate={onNavigate} />
          <NavSection title={tr('Danh mục dùng chung')} items={catalogItems} route={route} onNavigate={onNavigate} />
          {isAdmin ? (
            <NavSection title={tr('Quản trị hệ thống')} items={adminItems} route={route} onNavigate={onNavigate} />
          ) : null}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="print:hidden sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b bg-background px-5 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={sidebarToggleLabel}
              title={sidebarToggleLabel}
              aria-expanded={!isSidebarHidden}
              aria-controls="app-sidebar"
              data-testid="sidebar-toggle"
              onClick={toggleSidebar}
            >
              <SidebarToggleIcon />
            </Button>
            <div className="flex items-center gap-2">
              <Building2 className="size-4 text-muted-foreground" />
              <span className="text-xs font-medium text-muted-foreground">{tr('Đơn vị làm việc')}</span>
              {custodianItems.length > 1 ? (
                <Select
                  items={custodianItems}
                  value={String(activeCustodianId)}
                  onValueChange={(value) => {
                    if (!value) return;
                    const nextId = Number(value);
                    if (selectableCustodianIds.includes(nextId)) {
                      selectCustodian(nextId);
                    }
                  }}
                >
                  <SelectTrigger
                    aria-label={tr('Đơn vị làm việc')}
                    data-testid="active-custodian-select"
                    className="w-60"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    <SelectGroup>
                      {custodianItems.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              ) : (
                <Badge variant="secondary" data-testid="active-custodian-badge" className="font-medium">
                  {getCustodianShortLabel(activeCustodianId)}
                </Badge>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <LanguageSwitch />
            <ThemeSwitch />
            <Tooltip>
              <TooltipTrigger
                render={
                  <div
                    className="flex items-center gap-2 rounded-md border bg-muted/40 px-2.5 py-1 text-xs"
                    data-testid="authenticated-user"
                  >
                    <User className="size-3.5 text-muted-foreground" />
                    <span className="font-medium">{activeUser}</span>
                    {canEditCatalog ? <Badge variant="outline">{tr('Danh mục')}</Badge> : null}
                    {canOperateCustody ? <Badge variant="outline">{tr('Ấn chỉ')}</Badge> : null}
                    {isAdmin ? <Badge variant="outline">{tr('Quản trị')}</Badge> : null}
                  </div>
                }
              />
              <TooltipContent>
                <div className="space-y-0.5 text-xs">
                  <div>{tr('Access token hết hạn')}: {formatTime(accessTokenExpiresAt)}</div>
                  <div>{tr('Phiên (refresh) hết hạn')}: {formatTime(refreshTokenExpiresAt)}</div>
                </div>
              </TooltipContent>
            </Tooltip>

            <Button
              variant="outline"
              size="sm"
              onClick={() => logoutMutation.mutate()}
              disabled={logoutMutation.isPending}
              data-testid="logout-button"
            >
              <LogOut className="size-3.5" />
              {tr('Đăng xuất')}
            </Button>
          </div>
        </header>

        <main className="flex-1 p-5">{children}</main>
      </div>
    </div>
  );
}
