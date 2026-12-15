import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Pencil, Plus, Printer, RotateCcw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { DatePicker } from '@/components/shared/date-picker';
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
  formatCurrency,
  formatNumber,
  getPackagingUnitName,
  getPrinterName,
  PRINTERS,
} from '@/lib/reference-data';
import type { PrintBatch, PublicationTemplate } from '@/lib/types';
import { cn } from '@/lib/utils';
import { BatchFormSheet } from './batch-form-sheet';

export function PrintBatchesPage() {
  const { isEntryMode } = useWorkspace();

  const [batches, setBatches] = useState<PrintBatch[]>([]);
  const [templates, setTemplates] = useState<PublicationTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);

  const [templateFilter, setTemplateFilter] = useState('ALL');
  const [printerFilter, setPrinterFilter] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingBatch, setEditingBatch] = useState<PrintBatch | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PrintBatch | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [batchList, tplList] = await Promise.all([
        api.listPrintBatches(),
        api.listAllCertificateTemplates(),
      ]);
      setBatches(batchList);
      setTemplates(tplList);
    } catch (err) {
      setLoadError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const templateById = useMemo(
    () => new Map(templates.map((t) => [t.id, t])),
    [templates],
  );

  const filteredBatches = useMemo(() => {
    return batches.filter((b) => {
      if (templateFilter !== 'ALL' && String(b.templateId ?? '') !== templateFilter) {
        return false;
      }
      if (printerFilter !== 'ALL' && String(b.printerId) !== printerFilter) {
        return false;
      }
      if (dateFrom && b.printedOn < dateFrom) return false;
      if (dateTo && b.printedOn > dateTo) return false;
      return true;
    });
  }, [batches, templateFilter, printerFilter, dateFrom, dateTo]);

  const selectedBatch = useMemo(
    () => batches.find((b) => b.id === selectedId) ?? null,
    [batches, selectedId],
  );

  const totalCost = useMemo(
    () => filteredBatches.reduce((sum, b) => sum + b.quantity * b.unitCost, 0),
    [filteredBatches],
  );

  const handleReset = () => {
    setTemplateFilter('ALL');
    setPrinterFilter('ALL');
    setDateFrom('');
    setDateTo('');
  };

  const handleExportCsv = () => {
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
      filteredBatches.map((b) => {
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
    setLoadError(null);
    try {
      await api.deletePrintBatch(deleteTarget.id);
      toast.success(`Đã xóa lô in #${deleteTarget.id}.`);
      setDeleteTarget(null);
      setSelectedId(null);
      await loadData();
    } catch (err) {
      setLoadError(err);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const templateFilterItems = [
    { value: 'ALL', label: 'Tất cả mẫu ấn chỉ' },
    ...templates.map((t) => ({ value: String(t.id), label: `${t.code} v${t.version} — ${t.name}` })),
  ];
  const printerFilterItems = [
    { value: 'ALL', label: 'Tất cả nhà in' },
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
          {isEntryMode ? (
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
              value={templateFilter}
              onValueChange={(v) => setTemplateFilter(v ?? 'ALL')}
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
              value={printerFilter}
              onValueChange={(v) => setPrinterFilter(v ?? 'ALL')}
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
              value={dateFrom}
              onValueChange={setDateFrom}
            />
            <DatePicker
              aria-label="In đến ngày"
              placeholder="In đến ngày"
              value={dateTo}
              onValueChange={setDateTo}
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
          ) : filteredBatches.length === 0 ? (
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
                {filteredBatches.map((batch) => {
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
                        <Badge variant="secondary">{batch.status}</Badge>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}

          <StatusFooter
            left={`Hiển thị ${filteredBatches.length} / ${batches.length} lô in`}
            right={<span>Tổng chi phí lọc: {formatCurrency(totalCost)}</span>}
          />
        </CardContent>
      </Card>

      <BatchFormSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        editingBatch={editingBatch}
        templates={templates}
        readOnly={!isEntryMode}
        onSaved={loadData}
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
