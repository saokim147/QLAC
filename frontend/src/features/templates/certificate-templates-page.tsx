import { useEffect, useMemo, useState } from 'react';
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
import { ListPager } from '@/components/shared/list-pager';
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
import { StatusBadge } from '@/components/shared/status-badge';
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
import { useTranslate } from '@/i18n/translate';
import { useCanEditCatalog } from '@/hooks/auth';
import {
  useAllCertificateTemplates,
  useAllPrintBatches,
  useCertificateTemplatesPage,
  useRetireCertificateTemplate,
} from '@/hooks/catalog';
import { useStockReceipts } from '@/hooks/custody';
import { getTemplateImageContentUrl, listCertificateTemplates } from '@/api/catalog';
import {
  getCustodianShortLabel,
  getPackagingUnitName,
  getSerialSchema,
  getSerialSchemaLabel,
} from '@/reference-data';
import type { PublicationTemplate, TemplateSortKey } from '@/types/catalog';
import { cn } from '@/utils/cn';
import { downloadCsv } from '@/utils/csv';
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, PAGE_SIZES } from '@/utils/pagination';
import { TemplateFormSheet } from './template-form-sheet';
import { getTemplateImageLabel } from './template-image-helpers';
import { TemplateImageViewerDialog } from './template-image-viewer-dialog';
import {
  NO_TEMPLATE_FILTERS,
  sameTemplateFilters,
  toTemplateQuery,
  type TemplateListFilters,
} from './template-list-query';
import { Trans } from '@/i18n/trans';

type SortKey = TemplateSortKey;

const FILTER_DEBOUNCE_MS = 300;

export function CertificateTemplatesPage() {
  const tr = useTranslate();
  const canEditCatalog = useCanEditCatalog();

  const [filters, setFilters] = useState<TemplateListFilters>(NO_TEMPLATE_FILTERS);
  const [applied, setApplied] = useState<TemplateListFilters>(NO_TEMPLATE_FILTERS);
  const [sortKey, setSortKey] = useState<SortKey>('id');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

  const [actionError, setActionError] = useState<unknown>(null);

  const pageQuery = useCertificateTemplatesPage(
    toTemplateQuery(applied, sortKey, sortDir === 'desc', page, pageSize),
  );
  const allTemplatesQuery = useAllCertificateTemplates();
  const batchesQuery = useAllPrintBatches();
  const receiptsQuery = useStockReceipts();

  const result = pageQuery.data ?? null;
  const allTemplates = allTemplatesQuery.data ?? [];
  const batches = useMemo(() => batchesQuery.data ?? [], [batchesQuery.data]);
  const loading =
    pageQuery.isPending || allTemplatesQuery.isPending || batchesQuery.isPending || receiptsQuery.isPending;
  const loadError =
    pageQuery.error ?? allTemplatesQuery.error ?? batchesQuery.error ?? receiptsQuery.error ?? actionError;

  const [selectedId, setSelectedId] = useState<number | null>(null);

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

  const loadFilteredTemplates = async () => {
    const rows: PublicationTemplate[] = [];
    for (let next = 1; ; next++) {
      const chunk = await listCertificateTemplates(
        toTemplateQuery(applied, sortKey, sortDir === 'desc', next, MAX_PAGE_SIZE),
      );
      rows.push(...chunk.items);
      if (!chunk.hasNextPage) return rows;
    }
  };

  const retireMutation = useRetireCertificateTemplate();

  const receivedTemplateIds = useMemo(
    () => new Set((receiptsQuery.data ?? []).flatMap((r) => r.lines.map((l) => l.templateId))),
    [receiptsQuery.data],
  );

  const batchTemplateIds = useMemo(
    () => new Set(batches.map((b) => b.templateId).filter((id): id is number => id != null)),
    [batches],
  );

  const selectedTemplate = useMemo(
    () => result?.items.find((t) => t.id === selectedId) ?? null,
    [result, selectedId],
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

  const pageSizeItems = PAGE_SIZES.map((size) => ({
    value: String(size),
    label: tr('{size} dòng / trang', { size }),
  }));

  const handleExportCsv = async () => {
    try {
      setActionError(null);
      const rows = await loadFilteredTemplates();
      downloadCsv(
        'danh-muc-mau-an-chi.csv',
        [
          'ID',
          tr('Mã mẫu'),
          tr('Phiên bản'),
          tr('Tên mẫu'),
          tr('Nghiệp vụ'),
          tr('Đối tượng'),
          tr('Cách theo dõi'),
          'Serial Schema',
          tr('Số liên'),
          tr('Nội dung'),
          tr('Phạm vi'),
          tr('ĐV phân phối'),
          tr('ĐV quản lý'),
          tr('QĐ ban hành'),
          tr('Ngày duyệt'),
          tr('Trạng thái'),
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
      setActionError(err);
    }
  };

  const handleConfirmRetire = async () => {
    if (!retireTarget) return;
    setRetiring(true);
    try {
      setActionError(null);
      await retireMutation.mutateAsync(retireTarget.id);
      toast.success(tr('Đã ngưng sử dụng mẫu ấn chỉ {code}.', { code: retireTarget.code }));
      setRetireTarget(null);
    } catch (err) {
      setActionError(err);
    } finally {
      setRetiring(false);
    }
  };

  const trackingItems = [
    { value: 'ALL', label: tr('Tất cả cách theo dõi') },
    { value: 'SERIALIZED', label: tr('Theo Seri (SERIALIZED)') },
    { value: 'QUANTITY', label: tr('Theo Số lượng (QUANTITY)') },
  ];
  const scopeItems = [
    { value: 'ALL', label: tr('Tất cả phạm vi') },
    { value: 'HQ_SHARED', label: 'HQ_SHARED' },
    { value: 'BRANCH_LOCKED', label: 'BRANCH_LOCKED' },
  ];
  const statusItems = [
    { value: 'ALL', label: tr('Tất cả trạng thái') },
    { value: 'ACTIVE', label: tr('Đang sử dụng (ACTIVE)') },
    { value: 'RETIRED', label: tr('Ngưng sử dụng (RETIRED)') },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{tr('Danh mục Mẫu ấn chỉ')}</h1>
          <p className="text-sm text-muted-foreground">
            {tr('Quản lý quy cách mẫu ấn chỉ, cấu hình seri, phạm vi sở hữu và phiên bản ban hành. Nhấp đúp vào một dòng để xem hoặc sửa.')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEditCatalog ? (
            <>
              <Button
                onClick={() => {
                  setEditingTemplate(null);
                  setSheetOpen(true);
                }}
              >
                <Plus data-icon="inline-start" />
                {tr('Thêm mới')}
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
                {tr('Sửa')}
              </Button>
              <Button
                variant="destructive"
                disabled={!selectedTemplate || selectedTemplate.status !== 'ACTIVE'}
                onClick={() => {
                  if (selectedTemplate) setRetireTarget(selectedTemplate);
                }}
              >
                <Archive data-icon="inline-start" />
                {tr('Ngưng sử dụng')}
              </Button>
            </>
          ) : null}
          <Button variant="outline" onClick={handleExportCsv}>
            <Download data-icon="inline-start" />
            {tr('Xuất CSV')}
          </Button>
        </div>
      </div>

      <ApiErrorBanner error={loadError} />

      <Card>
        <CardHeader>
          <CardTitle>{tr('Bộ lọc tìm kiếm')}</CardTitle>
          <CardDescription>{tr('Lọc nhanh theo mã mẫu, nghiệp vụ, cách theo dõi và trạng thái.')}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-6">
            <Input
              aria-label={tr('Tìm theo mã hoặc tên mẫu')}
              placeholder={tr('Mã / Tên mẫu...')}
              value={filters.search}
              onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
            />
            <Input
              aria-label={tr('Lọc theo nghiệp vụ')}
              placeholder={tr('Nghiệp vụ (VD: BH XeCG)')}
              value={filters.lineOfBusiness}
              onChange={(e) => setFilters((f) => ({ ...f, lineOfBusiness: e.target.value }))}
            />
            <Select
              items={trackingItems}
              value={filters.trackingMode}
              onValueChange={(v) => setFilters((f) => ({ ...f, trackingMode: v ?? 'ALL' }))}
            >
              <SelectTrigger aria-label={tr('Lọc cách theo dõi')} className="w-full">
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
              <SelectTrigger aria-label={tr('Lọc phạm vi')} className="w-full">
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
              <SelectTrigger aria-label={tr('Lọc trạng thái')} className="w-full">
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
              {tr('Tìm mới')}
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
                  <EmptyTitle>{tr('Chưa có mẫu ấn chỉ phù hợp')}</EmptyTitle>
                  <EmptyDescription>
                    {tr('Thay đổi điều kiện lọc hoặc nhấn "Thêm mới" để tạo mẫu ấn chỉ đầu tiên.')}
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
                        {tr('Mã mẫu')} <ArrowUpDown className="size-3.5" />
                      </button>
                    </TableHead>
                    <TableHead>{tr('Phiên bản')}</TableHead>
                    <TableHead aria-sort={sortState('name')}>
                      <button
                        type="button"
                        onClick={() => toggleSort('name')}
                        className="inline-flex items-center gap-1 font-medium"
                      >
                        {tr('Tên mẫu')} <ArrowUpDown className="size-3.5" />
                      </button>
                    </TableHead>
                    <TableHead>{tr('Hình ảnh')}</TableHead>
                    <TableHead>{tr('Nghiệp vụ / Đối tượng')}</TableHead>
                    <TableHead>{tr('Theo dõi & Serial Schema')}</TableHead>
                    <TableHead>{tr('Số liên / Nội dung')}</TableHead>
                    <TableHead>{tr('Phạm vi')}</TableHead>
                    <TableHead>{tr('QĐ ban hành & Duyệt')}</TableHead>
                    <TableHead aria-sort={sortState('status')}>
                      <button
                        type="button"
                        onClick={() => toggleSort('status')}
                        className="inline-flex items-center gap-1 font-medium"
                      >
                        {tr('Trạng thái')} <ArrowUpDown className="size-3.5" />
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
                              aria-label={tr('Xem {count} hình ảnh của {code}', {
                                count: tpl.images.length,
                                code: tpl.code,
                              })}
                              onClick={(e) => {
                                e.stopPropagation();
                                setPreviewTemplate(tpl);
                              }}
                              onDoubleClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1.5 rounded-md border bg-background px-1.5 py-1 text-xs transition-colors hover:bg-muted"
                            >
                              <img
                                src={getTemplateImageContentUrl(tpl.id, tpl.images[0].id)}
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
                            ? tr('{count} liên · {contentMode}', {
                              count: tpl.certificateDetail.plyCount,
                              contentMode: tpl.certificateDetail.contentMode,
                            })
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
                          <StatusBadge status={tpl.status} />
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
                  left={tr('Hiển thị {firstRow}–{lastRow} / {count} mẫu ấn chỉ', {
                    firstRow,
                    lastRow,
                    count: result.totalCount,
                  })}
                  right={
                    <>
                      <span>
                        {tr('Đang hoạt động')}: {allTemplates.filter((t) => t.status === 'ACTIVE').length}
                      </span>
                      <span>
                        {tr('Ngưng sử dụng|status')}: {allTemplates.filter((t) => t.status === 'RETIRED').length}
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
                      <SelectTrigger aria-label={tr('Số dòng mỗi trang')} className="w-40">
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
                      {tr('Trang')} {result.page} / {result.totalPages}
                    </span>
                  </div>

                  <ListPager result={result} onPageChange={goToPage} />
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
        hasReceivedStock={editingTemplate ? receivedTemplateIds.has(editingTemplate.id) : false}
        readOnly={!canEditCatalog || editingTemplate?.status === 'RETIRED'}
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
            <AlertDialogTitle>{tr('Ngưng sử dụng mẫu ấn chỉ?')}</AlertDialogTitle>
            <AlertDialogDescription>
              <Trans
                message="Mẫu {code} (v{version}) sẽ chuyển sang trạng thái {status}. Mẫu ngưng sử dụng không thể chỉnh sửa hoặc dùng cho lô in, phiếu nhập kho và phiếu cấp phát mới."
                values={{
                  code: <strong>{retireTarget?.code}</strong>,
                  version: retireTarget?.version,
                  status: <strong>RETIRED</strong>,
                }}
              />
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tr('Hủy')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={retiring}
              onClick={handleConfirmRetire}
            >
              {tr('Xác nhận ngưng sử dụng')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
