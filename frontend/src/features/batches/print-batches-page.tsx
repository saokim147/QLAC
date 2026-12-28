import { useEffect, useMemo, useState } from 'react';
import { getRouteApi } from '@tanstack/react-router';
import { Download, Pencil, Plus, Printer, RotateCcw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { listPrintBatches } from '@/api/catalog';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { DatePicker } from '@/components/shared/date-picker';
import { FilterSelect } from '@/components/shared/filter-select';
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
import { describeProgress, RECEIVING_STATUS_LABELS } from '@/features/batches/batch-receiving';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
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
import { useCanEditTemplate, useHasPermission } from '@/hooks/auth';
import {
  useAllCertificateTemplates,
  useAllPrinters,
  useDeletePrintBatch,
  usePrintBatchesPage,
} from '@/hooks/catalog';
import { getPackagingUnitName } from '@/reference-data';
import type { PrintBatch } from '@/types/catalog';
import { cn } from '@/utils/cn';
import { downloadCsv } from '@/utils/csv';
import { formatCurrency, formatNumber } from '@/utils/format';
import { MAX_PAGE_SIZE, PAGE_SIZES } from '@/utils/pagination';
import { toBatchQuery, type BatchListSearch } from './batch-list-search';
import { BatchFormSheet } from './batch-form-sheet';

const ALL = 'ALL';

const route = getRouteApi('/print-batches');


function toIdFilter(value: string | null): number | undefined {
  return value === null || value === ALL ? undefined : Number(value);
}

export function PrintBatchesPage() {
  const tr = useTranslate();
  const pageSizeItems = PAGE_SIZES.map((size) => ({ value: String(size), label: tr('{size} dòng / trang', { size }) }));
  const canEditCatalog = useHasPermission('catalog.write');
  const canEditTemplate = useCanEditTemplate();

  const search = route.useSearch();
  const navigate = route.useNavigate();
  const query = toBatchQuery(search);

  const [selectedId, setSelectedId] = useState<number | null>(null);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingBatch, setEditingBatch] = useState<PrintBatch | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PrintBatch | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [exportError, setExportError] = useState<unknown>(null);

  const deleteMutation = useDeletePrintBatch();
  const batchesQuery = usePrintBatchesPage(query);
  const templatesQuery = useAllCertificateTemplates();
  const printersQuery = useAllPrinters();
  const result = batchesQuery.data ?? null;
  const templates = useMemo(() => templatesQuery.data ?? [], [templatesQuery.data]);
  const printers = useMemo(() => printersQuery.data ?? [], [printersQuery.data]);
  const lastPage = Math.max(result?.totalPages ?? 1, 1);
  const isPastLastPage = result !== null && result.page > lastPage;
  const loading =
    batchesQuery.isPending || templatesQuery.isPending || printersQuery.isPending || isPastLastPage;
  const loadError =
    deleteMutation.error ??
    batchesQuery.error ??
    templatesQuery.error ??
    printersQuery.error ??
    exportError;

  const templateById = useMemo(
    () => new Map(templates.map((t) => [t.id, t])),
    [templates],
  );
  const printerById = useMemo(
    () => new Map(printers.map((p) => [p.id, p])),
    [printers],
  );
  const resolvePrinterName = (id: number | null | undefined): string => {
    if (id == null) return '—';
    return printerById.get(id)?.name ?? tr('Nhà in #{id}', { id });
  };

  const canEditBatch = (batch: PrintBatch | null) =>
    canEditTemplate(batch?.templateId != null ? templateById.get(batch.templateId) : undefined);
  const selectedBatch = result?.items.find((b) => b.id === selectedId) ?? null;

  const firstRow = result && result.items.length > 0 ? (result.page - 1) * result.pageSize + 1 : 0;
  const lastRow = firstRow > 0 && result ? firstRow + result.items.length - 1 : 0;

  useEffect(() => {
    if (isPastLastPage) {
      void navigate({ search: (current) => ({ ...current, page: lastPage }), replace: true });
    }
  }, [isPastLastPage, lastPage, navigate]);

  const changeSearch = (change: BatchListSearch) => {
    setSelectedId(null);
    void navigate({ search: (current) => ({ ...current, page: undefined, ...change }) });
  };

  const handleReset = () => {
    setSelectedId(null);
    void navigate({ search: { pageSize: search.pageSize } });
  };

  const loadFilteredBatches = async () => {
    const rows: PrintBatch[] = [];
    for (let page = 1; ; page++) {
      const chunk = await listPrintBatches({ ...query, page, pageSize: MAX_PAGE_SIZE });
      rows.push(...chunk.items);
      if (!chunk.hasNextPage) return rows;
    }
  };

  const handleExportCsv = async () => {
    let rows: PrintBatch[];
    try {
      setExportError(null);
      rows = await loadFilteredBatches();
    } catch (err) {
      setExportError(err);
      return;
    }
    downloadCsv(
      'danh-muc-lo-in.csv',
      [
        tr('Mã lô'),
        tr('Mã mẫu'),
        tr('Tên mẫu'),
        tr('Nhà in'),
        tr('Ngày in'),
        tr('Số lượng'),
        tr('Đơn vị'),
        tr('Từ seri'),
        tr('Đến seri'),
        tr('Đơn giá'),
        tr('Tiền tệ'),
        tr('Tổng chi phí'),
        tr('Trạng thái'),
        tr('Đã nhập kho'),
      ],
      rows.map((b) => {
        const tpl = b.templateId != null ? templateById.get(b.templateId) : undefined;
        return [
          b.id,
          tpl?.code ?? '',
          tpl?.name ?? '',
          resolvePrinterName(b.printerId),
          b.printedOn,
          b.quantity,
          getPackagingUnitName(b.quantityUnitId),
          b.serialFrom ?? '',
          b.serialTo ?? '',
          b.unitCost,
          b.currency,
          b.quantity * b.unitCost,
          b.receiving ? tr(RECEIVING_STATUS_LABELS[b.receiving.status]) : '',
          b.receiving ? describeProgress(b, b.receiving.received) : '',
        ];
      }),
    );
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteMutation.mutateAsync(deleteTarget.id);
      toast.success(tr('Đã xóa lô in #{id}.', { id: deleteTarget.id }));
      setDeleteTarget(null);
      setSelectedId(null);
    } catch {
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const templateFilterItems = [
    { value: ALL, label: tr('Tất cả mẫu') },
    ...templates.map((t) => ({ value: String(t.id), label: `${t.code} v${t.version} — ${t.name}` })),
  ];
  const printerFilterItems = [
    { value: ALL, label: tr('Tất cả nhà in') },
    ...printers.map((p) => ({
      value: String(p.id),
      label: `${p.name}${p.status === 'RETIRED' ? tr(' (đã ngưng)') : ''}`,
    })),
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold tracking-tight">{tr('Lô in|nav')}</h1>

        <div className="flex flex-wrap items-center gap-2">
          {canEditCatalog ? (
            <>
              <Button
                onClick={() => {
                  setEditingBatch(null);
                  setSheetOpen(true);
                }}
              >
                <Plus data-icon="inline-start" />
                {tr('Thêm lô in')}
              </Button>
              <Button
                variant="outline"
                disabled={!selectedBatch || !canEditBatch(selectedBatch)}
                onClick={() => {
                  if (!selectedBatch) return;
                  setEditingBatch(selectedBatch);
                  setSheetOpen(true);
                }}
              >
                <Pencil data-icon="inline-start" />
                {tr('Sửa')}
              </Button>
              <Button
                variant="destructive"
                disabled={!selectedBatch || !canEditBatch(selectedBatch)}
                onClick={() => {
                  if (selectedBatch) setDeleteTarget(selectedBatch);
                }}
              >
                <Trash2 data-icon="inline-start" />
                {tr('Xóa')}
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
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
            <Select
              items={templateFilterItems}
              value={String(search.templateId ?? ALL)}
              onValueChange={(v) => changeSearch({ templateId: toIdFilter(v) })}
            >
              <SelectTrigger aria-label={tr('Lọc theo mẫu ấn chỉ')} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectGroup>
                  {templateFilterItems.map((i) => (
                    <SelectItem key={i.value} value={i.value}>
                      {i.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>

            <Select
              items={printerFilterItems}
              value={String(search.printerId ?? ALL)}
              onValueChange={(v) => changeSearch({ printerId: toIdFilter(v) })}
            >
              <SelectTrigger aria-label={tr('Lọc theo nhà in')} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectGroup>
                  {printerFilterItems.map((i) => (
                    <SelectItem key={i.value} value={i.value}>
                      {i.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>

            <DatePicker
              aria-label={tr('In từ ngày')}
              placeholder={tr('In từ ngày')}
              value={search.printedFrom ?? ''}
              onValueChange={(printedFrom) => changeSearch({ printedFrom })}
            />
            <DatePicker
              aria-label={tr('In đến ngày')}
              placeholder={tr('In đến ngày')}
              value={search.printedTo ?? ''}
              onValueChange={(printedTo) => changeSearch({ printedTo })}
            />

            <Button variant="outline" onClick={handleReset}>
              <RotateCcw data-icon="inline-start" />
              {tr('Tìm mới')}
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
          ) : result === null ? null : result.items.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Printer />
                </EmptyMedia>
                <EmptyTitle>{tr('Chưa có lô in nào')}</EmptyTitle>
              </EmptyHeader>
            </Empty>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{tr('Mã lô')}</TableHead>
                  <TableHead>{tr('Mẫu ấn chỉ')}</TableHead>
                  <TableHead>{tr('Nhà in')}</TableHead>
                  <TableHead>{tr('Ngày in')}</TableHead>
                  <TableHead className="text-right">{tr('Số lượng')}</TableHead>
                  <TableHead>{tr('Dải seri')}</TableHead>
                  <TableHead className="text-right">{tr('Đơn giá')}</TableHead>
                  <TableHead className="text-right">{tr('Tổng chi phí')}</TableHead>
                  <TableHead>{tr('Trạng thái')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {result.items.map((batch) => {
                  const tpl =
                    batch.templateId != null ? templateById.get(batch.templateId) : undefined;
                  const selected = batch.id === selectedId;
                  return (
                    <TableRow
                      key={batch.id}
                      data-state={selected ? 'selected' : undefined}
                      onClick={() => setSelectedId(batch.id)}
                      onDoubleClick={() => {
                        setSelectedId(batch.id);
                        setEditingBatch(batch);
                        setSheetOpen(true);
                      }}
                      className={cn('cursor-pointer', selected && 'bg-muted/70')}
                    >
                      <TableCell className="font-mono text-xs font-medium">{batch.id}</TableCell>
                      <TableCell>
                        {tpl ? (
                          <div className="flex flex-col">
                            <span className="font-medium">
                              {tpl.code} v{tpl.version}
                            </span>
                            <span className="max-w-56 truncate text-xs text-muted-foreground">
                              {tpl.name}
                            </span>
                          </div>
                        ) : (
                          '—'
                        )}
                      </TableCell>
                      <TableCell className="max-w-48 truncate text-xs">
                        {resolvePrinterName(batch.printerId)}
                      </TableCell>
                      <TableCell className="text-xs">{batch.printedOn}</TableCell>
                      <TableCell className="text-right text-xs">
                        {formatNumber(batch.quantity)} {getPackagingUnitName(batch.quantityUnitId)}
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {batch.serialFrom && batch.serialTo
                          ? `${batch.serialFrom} → ${batch.serialTo}`
                          : '—'}
                      </TableCell>
                      <TableCell className="text-right text-xs">
                        {formatCurrency(batch.unitCost, batch.currency)}
                      </TableCell>
                      <TableCell className="text-right text-xs font-medium">
                        {formatCurrency(batch.quantity * batch.unitCost, batch.currency)}
                      </TableCell>
                      <TableCell>
                        {batch.receiving ? (
                          <div className="flex flex-col items-start gap-1">
                            <StatusBadge status={batch.receiving.status}>
                              {tr(RECEIVING_STATUS_LABELS[batch.receiving.status])}
                            </StatusBadge>
                            {batch.receiving.status === 'PARTIALLY_RECEIVED' ? (
                              <span className="text-xs text-muted-foreground">
                                {describeProgress(batch, batch.receiving.received)}
                              </span>
                            ) : null}
                          </div>
                        ) : (
                          '—'
                        )}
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
                left={tr('Hiển thị {firstRow}-{lastRow} / {count} lô in', {
                  firstRow,
                  lastRow,
                  count: result.totalCount,
                })}
                right={<span>{tr('Tổng chi phí')}: {formatCurrency(result.totalCost)}</span>}
              />
              <div className="flex flex-wrap items-center justify-between gap-3 pt-4">
                <div className="flex items-center gap-3">
                  <FilterSelect
                    label={tr('Số dòng mỗi trang')}
                    items={pageSizeItems}
                    value={String(query.pageSize)}
                    onChange={(size) => changeSearch({ pageSize: Number(size) })}
                  />
                  <span className="text-sm whitespace-nowrap text-muted-foreground">
                    {tr('Trang')} {result.page} / {lastPage}
                  </span>
                </div>
                <ListPager result={result} onPageChange={(page) => changeSearch({ page })} />
              </div>
            </>
          ) : null}
        </CardContent>
      </Card>

      <BatchFormSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        editingBatch={editingBatch}
        templates={templates}
        printers={printers}
        readOnly={!canEditBatch(editingBatch)}
      />

      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tr('Xóa lô in')} #{deleteTarget?.id}?</AlertDialogTitle>
            <AlertDialogDescription>
              {tr('Không thể hoàn tác. Lô đã nhập kho thì không xóa được.')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tr('Hủy')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleting}
              onClick={handleConfirmDelete}
            >
              {tr('Xóa')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
