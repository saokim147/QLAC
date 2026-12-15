import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Download, PackageCheck, Plus, RotateCcw } from 'lucide-react';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { DatePicker } from '@/components/shared/date-picker';
import { StatusFooter } from '@/components/shared/status-footer';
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
  CUSTODIANS,
  formatCurrency,
  formatNumber,
  getCustodianShortLabel,
  getPackagingUnitName,
} from '@/lib/reference-data';
import type { PrintBatch, PublicationTemplate, StockReceipt, StockReceiptLine } from '@/lib/types';
import { CreateReceiptSheet } from './create-receipt-sheet';

interface TemplateRollup {
  templateId: number;
  lines: StockReceiptLine[];
  totalQuantity: number;
  totalSerialCount: number | null;
  totalAmount: number;
}

function groupReceiptLinesByTemplate(lines: StockReceiptLine[]): TemplateRollup[] {
  const byTemplate = new Map<number, StockReceiptLine[]>();
  for (const line of lines) {
    const bucket = byTemplate.get(line.templateId);
    if (bucket) bucket.push(line);
    else byTemplate.set(line.templateId, [line]);
  }

  return Array.from(byTemplate.entries()).map(([templateId, groupLines]) => {
    const totalQuantity = groupLines.reduce((sum, l) => sum + l.quantity, 0);
    const hasSerials = groupLines.some((l) => l.serialCount != null);
    const totalSerialCount = hasSerials
      ? groupLines.reduce((sum, l) => sum + (l.serialCount ?? 0), 0)
      : null;
    const totalAmount = groupLines.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0);
    return { templateId, lines: groupLines, totalQuantity, totalSerialCount, totalAmount };
  });
}

export function StockReceiptsPage() {
  const { isEntryMode } = useWorkspace();

  const [receipts, setReceipts] = useState<StockReceipt[]>([]);
  const [templates, setTemplates] = useState<PublicationTemplate[]>([]);
  const [batches, setBatches] = useState<PrintBatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);

  // Filters
  const [codeFilter, setCodeFilter] = useState('');
  const [custodianFilter, setCustodianFilter] = useState('ALL');
  const [templateFilter, setTemplateFilter] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Expand state for 3-level grid
  const [expandedReceipts, setExpandedReceipts] = useState<Set<number>>(new Set());
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());

  const [sheetOpen, setSheetOpen] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [receiptList, templateList, batchList] = await Promise.all([
        api.listStockReceipts(),
        api.listAllCertificateTemplates(),
        api.listPrintBatches(),
      ]);
      setReceipts(receiptList);
      setTemplates(templateList);
      setBatches(batchList);
    } catch (err) {
      setLoadError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const templateById = useMemo(() => new Map(templates.map((t) => [t.id, t])), [templates]);

  const filteredReceipts = useMemo(() => {
    const q = codeFilter.trim().toLowerCase();
    return receipts.filter((r) => {
      if (q && !r.code.toLowerCase().includes(q)) return false;
      if (custodianFilter !== 'ALL' && String(r.receivingCustodianId) !== custodianFilter) {
        return false;
      }
      if (
        templateFilter !== 'ALL' &&
        !r.lines.some((l) => String(l.templateId) === templateFilter)
      ) {
        return false;
      }
      if (dateFrom && r.receivedOn < dateFrom) return false;
      if (dateTo && r.receivedOn > dateTo) return false;
      return true;
    });
  }, [receipts, codeFilter, custodianFilter, templateFilter, dateFrom, dateTo]);

  const grandTotalAmount = useMemo(
    () =>
      filteredReceipts.reduce(
        (sum, r) => sum + r.lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0),
        0,
      ),
    [filteredReceipts],
  );

  const toggleReceipt = (id: number) => {
    setExpandedReceipts((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleGroup = (key: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleReset = () => {
    setCodeFilter('');
    setCustodianFilter('ALL');
    setTemplateFilter('ALL');
    setDateFrom('');
    setDateTo('');
  };

  const handleExportCsv = () => {
    const rows: Array<Array<string | number | null>> = [];
    for (const r of filteredReceipts) {
      for (const l of r.lines) {
        const tpl = templateById.get(l.templateId);
        rows.push([
          r.code,
          r.receivedOn,
          getCustodianShortLabel(r.receivingCustodianId),
          r.recordedBy,
          r.attachmentRef ?? '',
          tpl?.code ?? `#${l.templateId}`,
          tpl?.name ?? '',
          l.printBatchId != null ? `#${l.printBatchId}` : '',
          l.quantity,
          getPackagingUnitName(l.packagingUnitId),
          l.serialFrom ?? '',
          l.serialTo ?? '',
          l.serialCount ?? '',
          l.unitPrice,
          l.quantity * l.unitPrice,
        ]);
      }
    }
    downloadCsv(
      'phieu-nhap-kho-an-chi.csv',
      [
        'Mã phiếu',
        'Ngày nhận',
        'Đơn vị nhận',
        'Người ghi nhận',
        'Chứng từ',
        'Mã mẫu',
        'Tên mẫu',
        'Lô in',
        'Số lượng',
        'Đơn vị',
        'Từ seri',
        'Đến seri',
        'Số tờ',
        'Đơn giá',
        'Thành tiền',
      ],
      rows,
    );
  };

  const custodianItems = [
    { value: 'ALL', label: 'Tất cả đơn vị nhận' },
    ...CUSTODIANS.map((c) => ({ value: String(c.id), label: c.shortLabel })),
  ];
  const templateItems = [
    { value: 'ALL', label: 'Tất cả mẫu ấn chỉ' },
    ...templates.map((t) => ({ value: String(t.id), label: `${t.code} v${t.version} — ${t.name}` })),
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Nhận ấn chỉ (Nhập kho)</h1>
          <p className="text-sm text-muted-foreground">
            Ghi nhận chứng từ nhập kho bất biến và tra cứu chi tiết 3 cấp (Phiếu → Mẫu ấn chỉ → Dải
            seri).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isEntryMode ? (
            <Button onClick={() => setSheetOpen(true)}>
              <Plus data-icon="inline-start" />
              Nhập kho mới
            </Button>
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
          <CardTitle>Bộ lọc chứng từ nhập kho</CardTitle>
          <CardDescription>Lọc theo mã phiếu, đơn vị nhận, mẫu ấn chỉ và ngày nhận.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-6">
            <Input
              aria-label="Tìm theo mã phiếu nhập"
              placeholder="Mã phiếu (VD: PN250001)"
              value={codeFilter}
              onChange={(e) => setCodeFilter(e.target.value)}
            />
            <Select
              items={custodianItems}
              value={custodianFilter}
              onValueChange={(v) => setCustodianFilter(v ?? 'ALL')}
            >
              <SelectTrigger aria-label="Lọc đơn vị nhận" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectGroup>
                  {custodianItems.map((i) => (
                    <SelectItem key={i.value} value={i.value}>
                      {i.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            <Select
              items={templateItems}
              value={templateFilter}
              onValueChange={(v) => setTemplateFilter(v ?? 'ALL')}
            >
              <SelectTrigger aria-label="Lọc mẫu ấn chỉ" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectGroup>
                  {templateItems.map((i) => (
                    <SelectItem key={i.value} value={i.value}>
                      {i.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            <DatePicker
              aria-label="Nhận từ ngày"
              placeholder="Nhận từ ngày"
              value={dateFrom}
              onValueChange={setDateFrom}
            />
            <DatePicker
              aria-label="Nhận đến ngày"
              placeholder="Nhận đến ngày"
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
            </div>
          ) : filteredReceipts.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <PackageCheck />
                </EmptyMedia>
                <EmptyTitle>Chưa có phiếu nhập kho</EmptyTitle>
                <EmptyDescription>
                  Nhấn &quot;Nhập kho mới&quot; để tiếp nhận ấn chỉ vào tồn kho đơn vị.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10" />
                  <TableHead>Mã phiếu</TableHead>
                  <TableHead>Ngày nhận</TableHead>
                  <TableHead>Đơn vị nhận</TableHead>
                  <TableHead>Người ghi nhận</TableHead>
                  <TableHead>Chứng từ</TableHead>
                  <TableHead className="text-right">Số dòng</TableHead>
                  <TableHead className="text-right">Tổng thành tiền</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredReceipts.map((receipt) => {
                  const isOpen = expandedReceipts.has(receipt.id);
                  const totalAmount = receipt.lines.reduce(
                    (sum, l) => sum + l.quantity * l.unitPrice,
                    0,
                  );
                  const groups = isOpen ? groupReceiptLinesByTemplate(receipt.lines) : [];

                  return (
                    <Fragment key={receipt.id}>
                      <TableRow data-testid="receipt-level1-row">
                        <TableCell>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            aria-label={`Mở rộng phiếu ${receipt.code}`}
                            aria-expanded={isOpen}
                            onClick={() => toggleReceipt(receipt.id)}
                          >
                            {isOpen ? <ChevronDown /> : <ChevronRight />}
                          </Button>
                        </TableCell>
                        <TableCell className="font-mono text-xs font-semibold">
                          {receipt.code}
                        </TableCell>
                        <TableCell className="text-xs">{receipt.receivedOn}</TableCell>
                        <TableCell className="text-xs">
                          {getCustodianShortLabel(receipt.receivingCustodianId)}
                        </TableCell>
                        <TableCell className="text-xs">{receipt.recordedBy}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {receipt.attachmentRef || '—'}
                        </TableCell>
                        <TableCell className="text-right text-xs">{receipt.lines.length}</TableCell>
                        <TableCell className="text-right text-xs font-medium">
                          {formatCurrency(totalAmount)}
                        </TableCell>
                      </TableRow>

                      {isOpen
                        ? groups.map((group) => {
                            const groupKey = `${receipt.id}-${group.templateId}`;
                            const groupOpen = expandedGroups.has(groupKey);
                            const tpl = templateById.get(group.templateId);
                            const tplCode = tpl?.code ?? `#${group.templateId}`;

                            return (
                              <Fragment key={groupKey}>
                                <TableRow
                                  data-testid="receipt-level2-row"
                                  className="bg-muted/40"
                                >
                                  <TableCell className="pl-6">
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon-xs"
                                      aria-label={`Mở rộng nhóm ${tplCode} của ${receipt.code}`}
                                      aria-expanded={groupOpen}
                                      onClick={() => toggleGroup(groupKey)}
                                    >
                                      {groupOpen ? <ChevronDown /> : <ChevronRight />}
                                    </Button>
                                  </TableCell>
                                  <TableCell colSpan={3} className="text-xs">
                                    <span className="font-semibold">{tplCode}</span>
                                    {tpl ? ` — ${tpl.name}` : ''}{' '}
                                    {tpl?.certificateDetail ? (
                                      <Badge variant="outline" className="ml-1.5 text-xs">
                                        {tpl.certificateDetail.trackingMode}
                                      </Badge>
                                    ) : null}
                                  </TableCell>
                                  <TableCell className="text-xs">
                                    SL ĐV: <strong>{formatNumber(group.totalQuantity)}</strong>
                                  </TableCell>
                                  <TableCell className="text-xs">
                                    Số tờ:{' '}
                                    <strong>
                                      {group.totalSerialCount != null
                                        ? formatNumber(group.totalSerialCount)
                                        : '—'}
                                    </strong>
                                  </TableCell>
                                  <TableCell className="text-right text-xs">
                                    {group.lines.length} dòng
                                  </TableCell>
                                  <TableCell className="text-right text-xs font-semibold">
                                    {formatCurrency(group.totalAmount)}
                                  </TableCell>
                                </TableRow>

                                {groupOpen
                                  ? group.lines.map((line) => (
                                      <TableRow
                                        key={line.id}
                                        data-testid="receipt-level3-row"
                                        className="bg-muted/15 text-xs"
                                      >
                                        <TableCell />
                                        <TableCell className="pl-10 text-muted-foreground">
                                          {line.printBatchId != null
                                            ? `Lô #${line.printBatchId}`
                                            : 'Không gắn lô'}
                                        </TableCell>
                                        <TableCell>
                                          {formatNumber(line.quantity)}{' '}
                                          {getPackagingUnitName(line.packagingUnitId)}
                                        </TableCell>
                                        <TableCell colSpan={2} className="font-mono">
                                          {line.serialFrom && line.serialTo
                                            ? `${line.serialFrom} → ${line.serialTo}`
                                            : 'Không quản lý seri'}
                                        </TableCell>
                                        <TableCell>
                                          {line.serialCount != null
                                            ? `${formatNumber(line.serialCount)} tờ`
                                            : '—'}
                                        </TableCell>
                                        <TableCell className="text-right">
                                          {formatCurrency(line.unitPrice)}
                                        </TableCell>
                                        <TableCell className="text-right font-medium">
                                          {formatCurrency(line.quantity * line.unitPrice)}
                                        </TableCell>
                                      </TableRow>
                                    ))
                                  : null}
                              </Fragment>
                            );
                          })
                        : null}
                    </Fragment>
                  );
                })}
              </TableBody>
            </Table>
          )}

          <StatusFooter
            left={`Hiển thị ${filteredReceipts.length} / ${receipts.length} phiếu nhập kho`}
            right={<span>Tổng giá trị nhập: {formatCurrency(grandTotalAmount)}</span>}
          />
        </CardContent>
      </Card>

      <CreateReceiptSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        templates={templates}
        batches={batches}
        onSaved={loadData}
      />
    </div>
  );
}
