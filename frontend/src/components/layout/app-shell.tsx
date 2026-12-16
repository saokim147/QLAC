import type { ReactNode } from 'react';
import {
  ArrowLeftRight,
  Building2,
  Eye,
  FileSpreadsheet,
  PackageCheck,
  PenLine,
  Printer,
  User,
  Warehouse,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useWorkspace, type RoleMode } from '@/context/workspace-context';
import { usePendingAllocationCount } from '@/hooks/custody';
import { CUSTODIANS } from '@/reference-data';
import { cn } from '@/utils/cn';

export type AppRoute = 'stock' | 'receipts' | 'allocations' | 'templates' | 'print-batches';

interface AppShellProps {
  route: AppRoute;
  onNavigate: (route: AppRoute) => void;
  children: ReactNode;
}

interface NavItem {
  route: AppRoute;
  label: string;
  icon: typeof Warehouse;
  badgeCount?: number;
}

export function AppShell({ route, onNavigate, children }: AppShellProps) {
  const {
    activeCustodianId,
    setActiveCustodianId,
    activeUser,
    setActiveUser,
    roleMode,
    setRoleMode,
  } = useWorkspace();

  const { data: pendingConfirmCount } = usePendingAllocationCount(activeCustodianId);

  const custodianItems = CUSTODIANS.map((c) => ({
    value: String(c.id),
    label: c.shortLabel,
  }));

  const custodyItems: NavItem[] = [
    { route: 'stock', label: 'Tồn kho đơn vị', icon: Warehouse },
    { route: 'receipts', label: 'Nhận ấn chỉ (Nhập kho)', icon: PackageCheck },
    {
      route: 'allocations',
      label: 'Cấp phát & Xác nhận',
      icon: ArrowLeftRight,
      badgeCount: pendingConfirmCount,
    },
  ];

  const catalogItems: NavItem[] = [
    { route: 'templates', label: 'Mẫu ấn chỉ', icon: FileSpreadsheet },
    { route: 'print-batches', label: 'Lô in ấn chỉ', icon: Printer },
  ];

  return (
    <div className="flex min-h-screen w-full bg-muted/30 text-foreground">
      <aside className="flex w-64 shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground">
        <div className="flex items-center gap-2.5 px-4 py-4">
          <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-xs font-bold text-primary-foreground">
            QL
          </div>
          <div className="flex flex-col">
            <span className="text-sm font-semibold leading-tight">QLAC</span>
            <span className="text-xs text-muted-foreground">Quản lý Ấn chỉ Bảo hiểm</span>
          </div>
        </div>
        <Separator />
        <nav aria-label="Điều hướng chính" className="flex flex-1 flex-col gap-5 p-3">
          <div className="flex flex-col gap-1">
            <div className="px-2 pb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Ấn chỉ &amp; Tồn kho
            </div>
            {custodyItems.map((item) => {
              const Icon = item.icon;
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
                    <Icon className="size-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badgeCount != null && item.badgeCount > 0 ? (
                    <Badge
                      variant="destructive"
                      data-testid="pending-confirm-badge"
                      className="px-1.5 py-0 text-xs"
                    >
                      {item.badgeCount}
                    </Badge>
                  ) : null}
                </a>
              );
            })}
          </div>

          <div className="flex flex-col gap-1">
            <div className="px-2 pb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Danh mục dùng chung
            </div>
            {catalogItems.map((item) => {
              const Icon = item.icon;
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
                    'flex items-center gap-2 rounded-md px-2.5 py-2 text-sm font-medium transition-colors',
                    active
                      ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                      : 'text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground',
                  )}
                >
                  <Icon className="size-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </a>
              );
            })}
          </div>
        </nav>

        <div className="border-t p-3 text-xs text-muted-foreground">
          Phase 0 &amp; 1 • Catalog + Custody
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b bg-background px-5 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <Building2 className="size-4 text-muted-foreground" />
              <span className="text-xs font-medium text-muted-foreground">Đơn vị làm việc</span>
              <Select
                items={custodianItems}
                value={String(activeCustodianId)}
                onValueChange={(value) => {
                  if (!value) return;
                  const nextId = Number(value);
                  if (Number.isInteger(nextId) && nextId > 0) {
                    setActiveCustodianId(nextId);
                  }
                }}
              >
                <SelectTrigger
                  aria-label="Đơn vị làm việc"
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
            </div>

            <div className="flex items-center gap-2">
              <User className="size-4 text-muted-foreground" />
              <Input
                aria-label="Người thao tác"
                data-testid="active-user-input"
                value={activeUser}
                onChange={(e) => setActiveUser(e.target.value)}
                placeholder="Tài khoản (VD: kt.tsc)"
                className="w-40"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <ToggleGroup
              aria-label="Chế độ vai trò"
              value={[roleMode]}
              variant="outline"
              size="sm"
              onValueChange={(values) => {
                const next = values[0] as RoleMode | undefined;
                if (next === 'entry' || next === 'leadership') {
                  setRoleMode(next);
                }
              }}
            >
              <ToggleGroupItem value="entry" aria-label="Nhập liệu">
                <PenLine className="size-3.5" />
                Nhập liệu
              </ToggleGroupItem>
              <ToggleGroupItem value="leadership" aria-label="Lãnh đạo / Xem báo cáo">
                <Eye className="size-3.5" />
                Lãnh đạo / Xem báo cáo
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
        </header>

        <main className="flex-1 p-5">{children}</main>
      </div>
    </div>
  );
}
