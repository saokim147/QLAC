import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowUpDown,
  Download,
  FileSpreadsheet,
  Image as ImageIcon,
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
import { useWorkspace } from '@/context/workspace-context';
import { api } from '@/lib/api';
import { downloadCsv } from '@/lib/csv';
import { buildPageNumbers } from '@/lib/pagination';
import {
  getCustodianShortLabel,
  getPackagingUnitName,
  getSerialSchema,
  getSerialSchemaLabel,
} from '@/lib/reference-data';
import type { PagedList, PrintBatch, PublicationTemplate, TemplateSortKey } from '@/lib/types';
import { cn } from '@/lib/utils';
import { TemplateFormSheet } from './template-form-sheet';
import { getTemplateImageLabel } from './template-image-helpers';
import { TemplateImageViewerDialog } from './template-image-viewer-dialog';
import {
  DEFAULT_TEMPLATE_PAGE_SIZE,
  MAX_TEMPLATE_PAGE_SIZE,
  NO_TEMPLATE_FILTERS,
  TEMPLATE_PAGE_SIZES,
  sameTemplateFilters,
  toTemplateQuery,
  type TemplateListFilters,
} from './template-list-query';

type SortKey = TemplateSortKey;

/** Text filters are sent to the server this long after the last keystroke. */
const FILTER_DEBOUNCE_MS = 300;

export function CertificateTemplatesPage() {
  const { isEntryMode } = useWorkspace();

  // The server filters, sorts and pages the list; the page only keeps the request and its result.
  const [filters, setFilters] = useState<TemplateListFilters>(NO_TEMPLATE_FILTERS);
  const [applied, setApplied] = useState<TemplateListFilters>(NO_TEMPLATE_FILTERS);
  const [sortKey, setSortKey] = useState<SortKey>('id');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_TEMPLATE_PAGE_SIZE);

  const [result, setResult] = useState<PagedList<PublicationTemplate> | null>(null);
  const [allTemplates, setAllTemplates] = useState<PublicationTemplate[]>([]);
  const [batches, setBatches] = useState<PrintBatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const latestRequest = useRef(0);

  // Selection
  const [selectedId, setSelectedId] = useState<number | null>(null);

  // Sheet & retire dialog
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<PublicationTemplate | null>(null);
  const [retireTarget, setRetireTarget] = useState<PublicationTemplate | null>(null);
  const [retiring, setRetiring] = useState(false);
  const [previewTemplate, setPreviewTemplate] = useState<PublicationTemplate | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setApplied((current) => (sameTemplateFilters(current, filters) ? current : filters));
      setPage(1);
    }, FILTER_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [filters]);

  const loadPage = useCallback(async () => {
    const requestId = ++latestRequest.current;
    setLoading(true);
    setLoadError(null);
    try {
      const [pageData, everyTemplate, printBatches] = await Promise.all([
        api.listCertificateTemplates(
          toTemplateQuery(applied, sortKey, sortDir === 'desc', page, pageSize),
        ),
        api.listAllCertificateTemplates(),
        api.listPrintBatches(),
      ]);
      if (requestId !== latestRequest.current) return;
      setResult(pageData);
      setAllTemplates(everyTemplate);
      setBatches(printBatches);
    } catch (err) {
      if (requestId === latestRequest.current) setLoadError(err);
    } finally {
      if (requestId === latestRequest.current) setLoading(false);
    }
  }, [applied, sortKey, sortDir, page, pageSize]);

  useEffect(() => {
    void loadPage();
  }, [loadPage, reloadKey]);

  /** Every row matching the current filters and sort, read page by page. */
  const loadFilteredTemplates = async () => {
    const rows: PublicationTemplate[] = [];
    for (let next = 1; ; next++) {
      const chunk = await api.listCertificateTemplates(
        toTemplateQuery(applied, sortKey, sortDir === 'desc', next, MAX_TEMPLATE_PAGE_SIZE),
      );
      rows.push(...chunk.items);
      if (!chunk.hasNextPage) return rows;
    }
  };

  const reload = async () => {
    setPage(1);
    setReloadKey((key) => key + 1);
  };

  const batchTemplateIds = useMemo(
    () => new Set(batches.map((b) => b.templateId).filter((id): id is number => id != null)),
    [batches],
  );

  const selectedTemplate = useMemo(
    () => result?.items.find((t) => t.id === selectedId) ?? null,
    [result, selectedId],
  );

  const pageNumbers = useMemo(
    () => (result ? buildPageNumbers(result.page, result.totalPages) : []),
    [result],
  );

  const firstRow = result && result.totalCount > 0 ? (result.page - 1) * result.pageSize + 1 : 0;
  const lastRow = firstRow > 0 && result ? firstRow + result.items.length - 1 : 0;

  const goToPage = (next: number) => {
    setPage(next);
    setSelectedId(null);
  };

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
    setPage(1);
  };

  const sortState = (key: SortKey) =>
    key === sortKey ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined;

  const pageSizeItems = TEMPLATE_PAGE_SIZES.map((size) => ({
    value: String(size),
    label: `${size} dòng / trang`,
  }));

  const handleExportCsv = async () => {
    try {
      const rows = await loadFilteredTemplates();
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
        rows.map((t) => {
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
    } catch (err) {
      setLoadError(err);
    }
  };

  const handleConfirmRetire = async () => {
    if (!retireTarget) return;
    setRetiring(true);
    try {
      await api.retireCertificateTemplate(retireTarget.id);
      toast.success(`Đã ngưng sử dụng mẫu ấn chỉ ${retireTarget.code}.`);
      setRetireTarget(null);
      reload();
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
              value={filters.search}
              onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
            />
            <Input
              aria-label="Lọc theo nghiệp vụ"
              placeholder="Nghiệp vụ (VD: BH XeCG)"
              value={filters.lineOfBusiness}
              onChange={(e) => setFilters((f) => ({ ...f, lineOfBusiness: e.target.value }))}
            />
            <Select
              items={trackingItems}
              value={filters.trackingMode}
              onValueChange={(v) => setFilters((f) => ({ ...f, trackingMode: v ?? 'ALL' }))}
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
              value={filters.ownershipScope}
              onValueChange={(v) => setFilters((f) => ({ ...f, ownershipScope: v ?? 'ALL' }))}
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
              value={filters.status}
              onValueChange={(v) => setFilters((f) => ({ ...f, status: v ?? 'ALL' }))}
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
            <Button variant="outline" onClick={() => setFilters(NO_TEMPLATE_FILTERS)}>
              <RotateCcw data-icon="inline-start" />
              Tìm mới
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-4">
          <div
            aria-busy={loading}
            className={cn('flex flex-col gap-4', loading && 'opacity-60 transition-opacity')}
          >
            {result === null ? (
              <div className="flex flex-col gap-2">
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
              </div>
            ) : result.items.length === 0 ? (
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
                    <TableHead aria-sort={sortState('id')}>
                      <button
                        type="button"
                        onClick={() => toggleSort('id')}
                        className="inline-flex items-center gap-1 font-medium"
                      >
                        ID <ArrowUpDown className="size-3.5" />
                      </button>
                    </TableHead>
                    <TableHead aria-sort={sortState('code')}>
                      <button
                        type="button"
                        onClick={() => toggleSort('code')}
                        className="inline-flex items-center gap-1 font-medium"
                      >
                        Mã mẫu <ArrowUpDown className="size-3.5" />
                      </button>
                    </TableHead>
                    <TableHead>Phiên bản</TableHead>
                    <TableHead aria-sort={sortState('name')}>
                      <button
                        type="button"
                        onClick={() => toggleSort('name')}
                        className="inline-flex items-center gap-1 font-medium"
                      >
                        Tên mẫu <ArrowUpDown className="size-3.5" />
                      </button>
                    </TableHead>
                    <TableHead>Hình ảnh</TableHead>
                    <TableHead>Nghiệp vụ / Đối tượng</TableHead>
                    <TableHead>Theo dõi &amp; Serial Schema</TableHead>
                    <TableHead>Số liên / Nội dung</TableHead>
                    <TableHead>Phạm vi</TableHead>
                    <TableHead>QĐ ban hành &amp; Duyệt</TableHead>
                    <TableHead aria-sort={sortState('status')}>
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
                  {result.items.map((tpl) => {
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
                          {tpl.images && tpl.images.length > 0 ? (
                            <button
                              type="button"
                              aria-label={`Xem ${tpl.images.length} hình ảnh của ${tpl.code}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setPreviewTemplate(tpl);
                              }}
                              onDoubleClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1.5 rounded-md border bg-background px-1.5 py-1 text-xs transition-colors hover:bg-muted"
                            >
                              <img
                                src={api.getTemplateImageContentUrl(tpl.id, tpl.images[0].id)}
                                alt={getTemplateImageLabel(
                                  tpl.images[0].kind,
                                  tpl.images[0].plyNumber,
                                )}
                                className="size-7 rounded object-cover"
                              />
                              <span className="inline-flex items-center gap-1 font-medium">
                                <ImageIcon className="size-3 text-muted-foreground" />
                                {tpl.images.length}
                              </span>
                            </button>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>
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

            {result ? (
              <>
                <StatusFooter
                  left={`Hiển thị ${firstRow}–${lastRow} / ${result.totalCount} mẫu ấn chỉ`}
                  right={
                    <>
                      <span>
                        Đang hoạt động: {allTemplates.filter((t) => t.status === 'ACTIVE').length}
                      </span>
                      <span>
                        Ngưng sử dụng: {allTemplates.filter((t) => t.status === 'RETIRED').length}
                      </span>
                    </>
                  }
                />

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <Select
                      items={pageSizeItems}
                      value={String(pageSize)}
                      onValueChange={(v) => {
                        setPageSize(Number(v));
                        setPage(1);
                      }}
                    >
                      <SelectTrigger aria-label="Số dòng mỗi trang" className="w-40">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent alignItemWithTrigger={false}>
                        <SelectGroup>
                          {pageSizeItems.map((i) => (
                            <SelectItem key={i.value} value={i.value}>
                              {i.label}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                    <span className="text-sm text-muted-foreground">
                      Trang {result.page} / {result.totalPages}
                    </span>
                  </div>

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
            ) : null}
          </div>
        </CardContent>
      </Card>

      <TemplateFormSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        editingTemplate={editingTemplate}
        allTemplates={allTemplates}
        hasPrintBatches={editingTemplate ? batchTemplateIds.has(editingTemplate.id) : false}
        readOnly={!isEntryMode || editingTemplate?.status === 'RETIRED'}
        onSaved={reload}
      />

      <TemplateImageViewerDialog
        template={previewTemplate}
        open={previewTemplate !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setPreviewTemplate(null);
        }}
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
