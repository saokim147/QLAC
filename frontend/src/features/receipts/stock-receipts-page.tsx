import { Fragment, useMemo, useState } from 'react';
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
import { useTranslate } from '@/i18n/translate';
import { useCanOperateCustody } from '@/hooks/auth';
import { useAllCertificateTemplates, useAllPrintBatches } from '@/hooks/catalog';
import { useStockReceipts } from '@/hooks/custody';
import { CUSTODIANS, getCustodianShortLabel, getPackagingUnitName } from '@/reference-data';
import type { StockReceiptLine } from '@/types/custody';
import { downloadCsv } from '@/utils/csv';
import { formatCurrency, formatNumber } from '@/utils/format';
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
  const tr = useTranslate();
  const canOperateCustody = useCanOperateCustody();

  const receiptsQuery = useStockReceipts();
  const templatesQuery = useAllCertificateTemplates();
  const batchesQuery = useAllPrintBatches();
  const receipts = useMemo(() => receiptsQuery.data ?? [], [receiptsQuery.data]);
  const templates = useMemo(() => templatesQuery.data ?? [], [templatesQuery.data]);
  const batches = batchesQuery.data ?? [];
  const loading = receiptsQuery.isPending || templatesQuery.isPending || batchesQuery.isPending;
  const loadError = receiptsQuery.error ?? templatesQuery.error ?? batchesQuery.error;

  const [codeFilter, setCodeFilter] = useState('');
  const [custodianFilter, setCustodianFilter] = useState('ALL');
  const [templateFilter, setTemplateFilter] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [expandedReceipts, setExpandedReceipts] = useState<Set<number>>(new Set());
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());

  const [sheetOpen, setSheetOpen] = useState(false);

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
        tr('Mã phiếu'),
        tr('Ngày nhận'),
        tr('Đơn vị nhận'),
        tr('Người ghi nhận'),
        tr('Chứng từ'),
        tr('Mã mẫu'),
        tr('Tên mẫu'),
        tr('Lô in'),
        tr('Số lượng'),
        tr('Đơn vị'),
        tr('Từ seri'),
        tr('Đến seri'),
        tr('Số tờ'),
        tr('Đơn giá'),
        tr('Thành tiền'),
      ],
      rows,
    );
  };

  const custodianItems = [
    { value: 'ALL', label: tr('Tất cả đơn vị nhận') },
    ...CUSTODIANS.map((c) => ({ value: String(c.id), label: c.shortLabel })),
  ];
  const templateItems = [
    { value: 'ALL', label: tr('Tất cả mẫu ấn chỉ') },
    ...templates.map((t) => ({ value: String(t.id), label: `${t.code} v${t.version} — ${t.name}` })),
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{tr('Nhận ấn chỉ (Nhập kho)')}</h1>
          <p className="text-sm text-muted-foreground">
            {tr('Ghi nhận chứng từ nhập kho bất biến và tra cứu chi tiết 3 cấp (Phiếu → Mẫu ấn chỉ → Dải seri).')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canOperateCustody ? (
            <Button onClick={() => setSheetOpen(true)}>
              <Plus data-icon="inline-start" />
              {tr('Nhập kho mới')}
            </Button>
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
          <CardTitle>{tr('Bộ lọc chứng từ nhập kho')}</CardTitle>
          <CardDescription>{tr('Lọc theo mã phiếu, đơn vị nhận, mẫu ấn chỉ và ngày nhận.')}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-6">
            <Input
              aria-label={tr('Tìm theo mã phiếu nhập')}
              placeholder={tr('Mã phiếu (VD: PN250001)')}
              value={codeFilter}
              onChange={(e) => setCodeFilter(e.target.value)}
            />
            <Select
              items={custodianItems}
              value={custodianFilter}
              onValueChange={(v) => setCustodianFilter(v ?? 'ALL')}
            >
              <SelectTrigger aria-label={tr('Lọc đơn vị nhận')} className="w-full">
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
              <SelectTrigger aria-label={tr('Lọc mẫu ấn chỉ')} className="w-full">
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
              aria-label={tr('Nhận từ ngày')}
              placeholder={tr('Nhận từ ngày')}
              value={dateFrom}
              onValueChange={setDateFrom}
            />
            <DatePicker
              aria-label={tr('Nhận đến ngày')}
              placeholder={tr('Nhận đến ngày')}
              value={dateTo}
              onValueChange={setDateTo}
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
            </div>
          ) : filteredReceipts.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <PackageCheck />
                </EmptyMedia>
                <EmptyTitle>{tr('Chưa có phiếu nhập kho')}</EmptyTitle>
                <EmptyDescription>
                  {tr('Nhấn "Nhập kho mới" để tiếp nhận ấn chỉ vào tồn kho đơn vị.')}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10" />
                  <TableHead>{tr('Mã phiếu')}</TableHead>
                  <TableHead>{tr('Ngày nhận')}</TableHead>
                  <TableHead>{tr('Đơn vị nhận')}</TableHead>
                  <TableHead>{tr('Người ghi nhận')}</TableHead>
                  <TableHead>{tr('Chứng từ')}</TableHead>
                  <TableHead className="text-right">{tr('Số dòng')}</TableHead>
                  <TableHead className="text-right">{tr('Tổng thành tiền')}</TableHead>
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
                            aria-label={tr('Mở rộng phiếu {code}', { code: receipt.code })}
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
                                      aria-label={tr('Mở rộng nhóm {tplCode} của {code}', {
                                        tplCode,
                                        code: receipt.code,
                                      })}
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
                                    {tr('SL ĐV')}: <strong>{formatNumber(group.totalQuantity)}</strong>
                                  </TableCell>
                                  <TableCell className="text-xs">
                                    {tr('Số tờ')}:{' '}
                                    <strong>
                                      {group.totalSerialCount != null
                                        ? formatNumber(group.totalSerialCount)
                                        : '—'}
                                    </strong>
                                  </TableCell>
                                  <TableCell className="text-right text-xs">
                                    {tr('{count} dòng', { count: group.lines.length })}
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
                                            ? tr('Lô #{printBatchId}', { printBatchId: line.printBatchId })
                                            : tr('Không gắn lô')}
                                        </TableCell>
                                        <TableCell>
                                          {formatNumber(line.quantity)}{' '}
                                          {getPackagingUnitName(line.packagingUnitId)}
                                        </TableCell>
                                        <TableCell colSpan={2} className="font-mono">
                                          {line.serialFrom && line.serialTo
                                            ? `${line.serialFrom} → ${line.serialTo}`
                                            : tr('Không quản lý seri')}
                                        </TableCell>
                                        <TableCell>
                                          {line.serialCount != null
                                            ? tr('{count} tờ', { count: formatNumber(line.serialCount) })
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
            left={tr('Hiển thị {shown} / {count} phiếu nhập kho', {
              shown: filteredReceipts.length,
              count: receipts.length,
            })}
            right={<span>{tr('Tổng giá trị nhập')}: {formatCurrency(grandTotalAmount)}</span>}
          />
        </CardContent>
      </Card>

      <CreateReceiptSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        templates={templates}
        batches={batches}
      />
    </div>
  );
}
