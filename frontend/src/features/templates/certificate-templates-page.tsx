import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowUpDown,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  RotateCcw,
} from 'lucide-react';
import { toast } from 'sonner';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { StatusFooter } from '@/components/shared/status-footer';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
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
import { useWorkspace } from '@/context/workspace-context';
import { api } from '@/lib/api';
import { downloadCsv } from '@/lib/csv';
import {
  getCustodianShortLabel,
  getPackagingUnitName,
  getSerialSchema,
  getSerialSchemaLabel,
} from '@/lib/reference-data';
import type { PrintBatch, PublicationTemplate } from '@/lib/types';
import { cn } from '@/lib/utils';
import { TemplateFormSheet } from './template-form-sheet';

type SortKey = 'id' | 'code' | 'name' | 'status';

export function CertificateTemplatesPage() {
  const { isEntryMode } = useWorkspace();

  const [templates, setTemplates] = useState<PublicationTemplate[]>([]);
  const [batches, setBatches] = useState<PrintBatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [lobFilter, setLobFilter] = useState('');
  const [trackingFilter, setTrackingFilter] = useState('ALL');
  const [scopeFilter, setScopeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Sort & selection
  const [sortKey, setSortKey] = useState<SortKey>('id');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [selectedId, setSelectedId] = useState<number | null>(null);

  // Sheet & retire dialog
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<PublicationTemplate | null>(null);
  const [retireTarget, setRetireTarget] = useState<PublicationTemplate | null>(null);
  const [retiring, setRetiring] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [tpls, printBatches] = await Promise.all([
        api.listCertificateTemplates(),
        api.listPrintBatches(),
      ]);
      setTemplates(tpls);
      setBatches(printBatches);
    } catch (err) {
      setLoadError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const batchTemplateIds = useMemo(
    () => new Set(batches.map((b) => b.templateId).filter((id): id is number => id != null)),
    [batches],
  );

  const filteredTemplates = useMemo(() => {
    const q = search.trim().toLowerCase();
    const lob = lobFilter.trim().toLowerCase();

    const rows = templates.filter((tpl) => {
      if (q && !tpl.code.toLowerCase().includes(q) && !tpl.name.toLowerCase().includes(q)) {
        return false;
      }
      if (lob && !(tpl.lineOfBusiness ?? '').toLowerCase().includes(lob)) {
        return false;
      }
      if (trackingFilter !== 'ALL' && tpl.certificateDetail?.trackingMode !== trackingFilter) {
        return false;
      }
      if (scopeFilter !== 'ALL' && tpl.ownershipScope !== scopeFilter) {
        return false;
      }
      if (statusFilter !== 'ALL' && tpl.status !== statusFilter) {
        return false;
      }
      return true;
    });

    rows.sort((a, b) => {
      let cmp: number;
      if (sortKey === 'id') cmp = a.id - b.id;
      else if (sortKey === 'code') cmp = a.code.localeCompare(b.code);
      else if (sortKey === 'name') cmp = a.name.localeCompare(b.name);
      else cmp = a.status.localeCompare(b.status);
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return rows;
  }, [templates, search, lobFilter, trackingFilter, scopeFilter, statusFilter, sortKey, sortDir]);

  const selectedTemplate = useMemo(
    () => templates.find((t) => t.id === selectedId) ?? null,
    [templates, selectedId],
  );

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const handleResetFilters = () => {
    setSearch('');
    setLobFilter('');
    setTrackingFilter('ALL');
    setScopeFilter('ALL');
    setStatusFilter('ALL');
  };

  const handleExportCsv = () => {
    downloadCsv(
      'danh-muc-mau-an-chi.csv',
      [
        'ID',
        'Mã mẫu',
        'Phiên bản',
        'Tên mẫu',
        'Nghiệp vụ',
        'Đối tượng',
        'Cách theo dõi',
        'Serial Schema',
        'Số liên',
        'Nội dung',
        'Phạm vi',
        'ĐV phân phối',
        'ĐV quản lý',
        'QĐ ban hành',
        'Ngày duyệt',
        'Trạng thái',
      ],
      filteredTemplates.map((t) => {
        const schema = getSerialSchema(t.certificateDetail?.serialSchemaId);
        return [
          t.id,
          t.code,
          t.version,
          t.name,
          t.lineOfBusiness ?? '',
          t.insuredObject ?? '',
          t.certificateDetail?.trackingMode ?? '',
          schema ? getSerialSchemaLabel(schema) : '',
          t.certificateDetail?.plyCount ?? '',
          t.certificateDetail?.contentMode ?? '',
          t.ownershipScope,
          getPackagingUnitName(t.distributionUnitId),
          getPackagingUnitName(t.managementUnitId),
          t.promulgationDecision ?? '',
          t.approvedAt ?? '',
          t.status,
        ];
      }),
    );
  };

  const handleConfirmRetire = async () => {
    if (!retireTarget) return;
    setRetiring(true);
    try {
      await api.retireCertificateTemplate(retireTarget.id);
      toast.success(`Đã ngưng sử dụng mẫu ấn chỉ ${retireTarget.code}.`);
      setRetireTarget(null);
      await loadData();
    } catch (err) {
      setLoadError(err);
    } finally {
      setRetiring(false);
    }
  };

  const trackingItems = [
    { value: 'ALL', label: 'Tất cả cách theo dõi' },
    { value: 'SERIALIZED', label: 'Theo Seri (SERIALIZED)' },
    { value: 'QUANTITY', label: 'Theo Số lượng (QUANTITY)' },
  ];
  const scopeItems = [
    { value: 'ALL', label: 'Tất cả phạm vi' },
    { value: 'HQ_SHARED', label: 'HQ_SHARED' },
    { value: 'BRANCH_LOCKED', label: 'BRANCH_LOCKED' },
  ];
  const statusItems = [
    { value: 'ALL', label: 'Tất cả trạng thái' },
    { value: 'ACTIVE', label: 'Đang sử dụng (ACTIVE)' },
    { value: 'RETIRED', label: 'Ngưng sử dụng (RETIRED)' },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Danh mục Mẫu ấn chỉ</h1>
          <p className="text-sm text-muted-foreground">
            Quản lý quy cách mẫu ấn chỉ, cấu hình seri, phạm vi sở hữu và phiên bản ban hành. Nhấp
            đúp vào một dòng để xem hoặc sửa.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isEntryMode ? (
            <>
              <Button
                onClick={() => {
                  setEditingTemplate(null);
                  setSheetOpen(true);
                }}
              >
                <Plus data-icon="inline-start" />
                Thêm mới
              </Button>
              <Button
                variant="outline"
                disabled={!selectedTemplate || selectedTemplate.status !== 'ACTIVE'}
                onClick={() => {
                  if (!selectedTemplate) return;
                  setEditingTemplate(selectedTemplate);
                  setSheetOpen(true);
                }}
              >
                <Pencil data-icon="inline-start" />
                Sửa
              </Button>
              <Button
                variant="destructive"
                disabled={!selectedTemplate || selectedTemplate.status !== 'ACTIVE'}
                onClick={() => {
                  if (selectedTemplate) setRetireTarget(selectedTemplate);
                }}
              >
                <Archive data-icon="inline-start" />
                Ngưng sử dụng
              </Button>
            </>
          ) : null}
          <Button variant="outline" onClick={handleExportCsv}>
            <Download data-icon="inline-start" />
            Xuất CSV
          </Button>
        </div>
      </div>

      <ApiErrorBanner error={loadError} />

      <Card>
        <CardHeader>
          <CardTitle>Bộ lọc tìm kiếm</CardTitle>
          <CardDescription>Lọc nhanh theo mã mẫu, nghiệp vụ, cách theo dõi và trạng thái.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-6">
            <Input
              aria-label="Tìm theo mã hoặc tên mẫu"
              placeholder="Mã / Tên mẫu..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <Input
              aria-label="Lọc theo nghiệp vụ"
              placeholder="Nghiệp vụ (VD: BH XeCG)"
              value={lobFilter}
              onChange={(e) => setLobFilter(e.target.value)}
            />
            <Select
              items={trackingItems}
              value={trackingFilter}
              onValueChange={(v) => setTrackingFilter(v ?? 'ALL')}
            >
              <SelectTrigger aria-label="Lọc cách theo dõi" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectGroup>
                  {trackingItems.map((i) => (
                    <SelectItem key={i.value} value={i.value}>
                      {i.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            <Select
              items={scopeItems}
              value={scopeFilter}
              onValueChange={(v) => setScopeFilter(v ?? 'ALL')}
            >
              <SelectTrigger aria-label="Lọc phạm vi" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectGroup>
                  {scopeItems.map((i) => (
                    <SelectItem key={i.value} value={i.value}>
                      {i.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            <Select
              items={statusItems}
              value={statusFilter}
              onValueChange={(v) => setStatusFilter(v ?? 'ALL')}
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
            <Button variant="outline" onClick={handleResetFilters}>
              <RotateCcw data-icon="inline-start" />
              Tìm mới
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-4">
          {loading ? (
            <div className="flex flex-col gap-2">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          ) : filteredTemplates.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <FileSpreadsheet />
                </EmptyMedia>
                <EmptyTitle>Chưa có mẫu ấn chỉ phù hợp</EmptyTitle>
                <EmptyDescription>
                  Thay đổi điều kiện lọc hoặc nhấn &quot;Thêm mới&quot; để tạo mẫu ấn chỉ đầu tiên.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>
                    <button
                      type="button"
                      onClick={() => toggleSort('id')}
                      className="inline-flex items-center gap-1 font-medium"
                    >
                      ID <ArrowUpDown className="size-3.5" />
                    </button>
                  </TableHead>
                  <TableHead>
                    <button
                      type="button"
                      onClick={() => toggleSort('code')}
                      className="inline-flex items-center gap-1 font-medium"
                    >
                      Mã mẫu <ArrowUpDown className="size-3.5" />
                    </button>
                  </TableHead>
                  <TableHead>Phiên bản</TableHead>
                  <TableHead>
                    <button
                      type="button"
                      onClick={() => toggleSort('name')}
                      className="inline-flex items-center gap-1 font-medium"
                    >
                      Tên mẫu <ArrowUpDown className="size-3.5" />
                    </button>
                  </TableHead>
                  <TableHead>Nghiệp vụ / Đối tượng</TableHead>
                  <TableHead>Theo dõi &amp; Serial Schema</TableHead>
                  <TableHead>Số liên / Nội dung</TableHead>
                  <TableHead>Phạm vi</TableHead>
                  <TableHead>QĐ ban hành &amp; Duyệt</TableHead>
                  <TableHead>
                    <button
                      type="button"
                      onClick={() => toggleSort('status')}
                      className="inline-flex items-center gap-1 font-medium"
                    >
                      Trạng thái <ArrowUpDown className="size-3.5" />
                    </button>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredTemplates.map((tpl) => {
                  const schema = getSerialSchema(tpl.certificateDetail?.serialSchemaId);
                  const selected = tpl.id === selectedId;
                  return (
                    <TableRow
                      key={tpl.id}
                      data-state={selected ? 'selected' : undefined}
                      onClick={() => setSelectedId(tpl.id)}
                      onDoubleClick={() => {
                        setSelectedId(tpl.id);
                        setEditingTemplate(tpl);
                        setSheetOpen(true);
                      }}
                      className={cn('cursor-pointer', selected && 'bg-muted/70')}
                    >
                      <TableCell className="font-mono text-xs">#{tpl.id}</TableCell>
                      <TableCell className="font-medium">{tpl.code}</TableCell>
                      <TableCell>v{tpl.version}</TableCell>
                      <TableCell className="max-w-64 truncate font-medium">{tpl.name}</TableCell>
                      <TableCell>
                        <div className="flex flex-col text-xs">
                          <span>{tpl.lineOfBusiness || '—'}</span>
                          <span className="text-muted-foreground">{tpl.insuredObject || ''}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-0.5">
                          <Badge variant="outline" className="w-fit text-xs">
                            {tpl.certificateDetail?.trackingMode ?? '—'}
                          </Badge>
                          {schema ? (
                            <span className="font-mono text-xs text-muted-foreground">
                              {getSerialSchemaLabel(schema)}
                            </span>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs">
                        {tpl.certificateDetail
                          ? `${tpl.certificateDetail.plyCount} liên · ${tpl.certificateDetail.contentMode}`
                          : '—'}
                      </TableCell>
                      <TableCell className="text-xs">
                        <div className="flex flex-col">
                          <span>{tpl.ownershipScope}</span>
                          {tpl.ownerUnitId != null ? (
                            <span className="text-muted-foreground">
                              {getCustodianShortLabel(tpl.ownerUnitId)}
                            </span>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs">
                        <div className="flex flex-col">
                          <span>{tpl.promulgationDecision ?? '—'}</span>
                          <span className="text-muted-foreground">{tpl.approvedAt ?? ''}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={tpl.status === 'ACTIVE' ? 'default' : 'secondary'}>
                          {tpl.status}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}

          <StatusFooter
            left={`Hiển thị ${filteredTemplates.length} / ${templates.length} mẫu ấn chỉ`}
            right={
              <>
                <span>
                  Đang hoạt động: {templates.filter((t) => t.status === 'ACTIVE').length}
                </span>
                <span>
                  Ngưng sử dụng: {templates.filter((t) => t.status === 'RETIRED').length}
                </span>
              </>
            }
          />
        </CardContent>
      </Card>

      <TemplateFormSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        editingTemplate={editingTemplate}
        allTemplates={templates}
        hasPrintBatches={editingTemplate ? batchTemplateIds.has(editingTemplate.id) : false}
        readOnly={!isEntryMode || editingTemplate?.status === 'RETIRED'}
        onSaved={loadData}
      />

      <AlertDialog open={Boolean(retireTarget)} onOpenChange={(o) => !o && setRetireTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Ngưng sử dụng mẫu ấn chỉ?</AlertDialogTitle>
            <AlertDialogDescription>
              Mẫu <strong>{retireTarget?.code}</strong> (v{retireTarget?.version}) sẽ chuyển sang
              trạng thái <strong>RETIRED</strong>. Mẫu ngưng sử dụng không thể chỉnh sửa hoặc dùng
              cho lô in, phiếu nhập kho và phiếu cấp phát mới.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Hủy</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={retiring}
              onClick={handleConfirmRetire}
            >
              Xác nhận ngưng sử dụng
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
