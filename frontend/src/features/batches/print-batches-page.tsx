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
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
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
import { useCanEditCatalog } from '@/hooks/auth';
import {
  useAllCertificateTemplates,
  useDeletePrintBatch,
  usePrintBatchesPage,
} from '@/hooks/catalog';
import { getPackagingUnitName, getPrinterName, PRINTERS } from '@/reference-data';
import type { PrintBatch } from '@/types/catalog';
import { cn } from '@/utils/cn';
import { downloadCsv } from '@/utils/csv';
import { formatCurrency, formatNumber } from '@/utils/format';
import { MAX_PAGE_SIZE, PAGE_SIZES } from '@/utils/pagination';
import { toBatchQuery, type BatchListSearch } from './batch-list-search';
import { BatchFormSheet } from './batch-form-sheet';

const ALL = 'ALL';

const route = getRouteApi('/print-batches');

const pageSizeItems = PAGE_SIZES.map((size) => ({
  value: String(size),
  label: `${size} dòng / trang`,
}));

function toIdFilter(value: string | null): number | undefined {
  return value === null || value === ALL ? undefined : Number(value);
}

export function PrintBatchesPage() {
  const canEditCatalog = useCanEditCatalog();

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
  const result = batchesQuery.data ?? null;
  const templates = useMemo(() => templatesQuery.data ?? [], [templatesQuery.data]);
  const lastPage = Math.max(result?.totalPages ?? 1, 1);
  const isPastLastPage = result !== null && result.page > lastPage;
  const loading = batchesQuery.isPending || templatesQuery.isPending || isPastLastPage;
  const loadError =
    deleteMutation.error ?? batchesQuery.error ?? templatesQuery.error ?? exportError;

  const templateById = useMemo(
    () => new Map(templates.map((t) => [t.id, t])),
    [templates],
  );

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
        'Mã lô',
        'Mã mẫu',
        'Tên mẫu',
        'Nhà in',
        'Ngày in',
        'Số lượng',
        'Đơn vị',
        'Từ seri',
        'Đến seri',
        'Đơn giá',
        'Tiền tệ',
        'Tổng chi phí',
        'Trạng thái',
      ],
      rows.map((b) => {
        const tpl = b.templateId != null ? templateById.get(b.templateId) : undefined;
        return [
          b.id,
          tpl?.code ?? '',
          tpl?.name ?? '',
          getPrinterName(b.printerId),
          b.printedOn,
          b.quantity,
          getPackagingUnitName(b.quantityUnitId),
          b.serialFrom ?? '',
          b.serialTo ?? '',
          b.unitCost,
          b.currency,
          b.quantity * b.unitCost,
          b.status,
        ];
      }),
    );
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteMutation.mutateAsync(deleteTarget.id);
      toast.success(`Đã xóa lô in #${deleteTarget.id}.`);
      setDeleteTarget(null);
      setSelectedId(null);
    } catch {
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const templateFilterItems = [
    { value: ALL, label: 'Tất cả mẫu ấn chỉ' },
    ...templates.map((t) => ({ value: String(t.id), label: `${t.code} v${t.version} — ${t.name}` })),
  ];
  const printerFilterItems = [
    { value: ALL, label: 'Tất cả nhà in' },
    ...PRINTERS.map((p) => ({ value: String(p.id), label: p.name })),
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Danh mục Lô in ấn chỉ</h1>
          <p className="text-sm text-muted-foreground">
            Theo dõi các lô in hoàn thành từ nhà in và dải seri nguồn để liên kết khi nhập kho.
          </p>
        </div>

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
                Thêm lô in
              </Button>
              <Button
                variant="outline"
                disabled={!selectedBatch}
                onClick={() => {
                  if (!selectedBatch) return;
                  setEditingBatch(selectedBatch);
                  setSheetOpen(true);
                }}
              >
                <Pencil data-icon="inline-start" />
                Sửa
              </Button>
              <Button
                variant="destructive"
                disabled={!selectedBatch}
                onClick={() => {
                  if (selectedBatch) setDeleteTarget(selectedBatch);
                }}
              >
                <Trash2 data-icon="inline-start" />
                Xóa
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
          <CardDescription>Lọc theo mẫu ấn chỉ, nhà in và khoảng ngày in.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
            <Select
              items={templateFilterItems}
              value={String(search.templateId ?? ALL)}
              onValueChange={(v) => changeSearch({ templateId: toIdFilter(v) })}
            >
              <SelectTrigger aria-label="Lọc theo mẫu ấn chỉ" className="w-full">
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
              <SelectTrigger aria-label="Lọc theo nhà in" className="w-full">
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
              aria-label="In từ ngày"
              placeholder="In từ ngày"
              value={search.printedFrom ?? ''}
              onValueChange={(printedFrom) => changeSearch({ printedFrom })}
            />
            <DatePicker
              aria-label="In đến ngày"
              placeholder="In đến ngày"
              value={search.printedTo ?? ''}
              onValueChange={(printedTo) => changeSearch({ printedTo })}
            />

            <Button variant="outline" onClick={handleReset}>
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
          ) : result === null ? null : result.items.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Printer />
                </EmptyMedia>
                <EmptyTitle>Chưa có lô in nào</EmptyTitle>
                <EmptyDescription>
                  Nhấn &quot;Thêm lô in&quot; để ghi nhận lô ấn chỉ đã hoàn thành từ nhà in.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Mã lô</TableHead>
                  <TableHead>Mẫu ấn chỉ</TableHead>
                  <TableHead>Nhà in</TableHead>
                  <TableHead>Ngày in</TableHead>
                  <TableHead className="text-right">Số lượng</TableHead>
                  <TableHead>Dải seri</TableHead>
                  <TableHead className="text-right">Đơn giá</TableHead>
                  <TableHead className="text-right">Tổng chi phí</TableHead>
                  <TableHead>Trạng thái</TableHead>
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
                      <TableCell className="font-mono text-xs font-medium">#{batch.id}</TableCell>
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
                        {getPrinterName(batch.printerId)}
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
                        <StatusBadge status={batch.status} />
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
                left={`Hiển thị ${firstRow}–${lastRow} / ${result.totalCount} lô in`}
                right={<span>Tổng chi phí lọc: {formatCurrency(result.totalCost)}</span>}
              />
              <div className="flex flex-wrap items-center justify-between gap-3 pt-4">
                <div className="flex items-center gap-3">
                  <FilterSelect
                    label="Số dòng mỗi trang"
                    items={pageSizeItems}
                    value={String(query.pageSize)}
                    onChange={(size) => changeSearch({ pageSize: Number(size) })}
                  />
                  <span className="text-sm whitespace-nowrap text-muted-foreground">
                    Trang {result.page} / {lastPage}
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
        readOnly={!canEditCatalog}
      />

      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Xóa lô in #{deleteTarget?.id}?</AlertDialogTitle>
            <AlertDialogDescription>
              Thao tác này xóa vĩnh viễn lô in khỏi hệ thống. Nếu lô in đã được tham chiếu trong
              phiếu nhập kho, máy chủ sẽ từ chối xóa.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Hủy</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleting}
              onClick={handleConfirmDelete}
            >
              Xác nhận xóa
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
