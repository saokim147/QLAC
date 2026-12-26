import { useMemo, useState } from 'react';
import { Download, PackageCheck, Plus, RotateCcw } from 'lucide-react';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { DatePicker } from '@/components/shared/date-picker';
import { DetailTableRow } from '@/components/shared/detail-table-row';
import { StatusFooter } from '@/components/shared/status-footer';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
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
import { downloadCsv } from '@/utils/csv';
import { formatCurrency } from '@/utils/format';
import { CreateReceiptSheet } from './create-receipt-sheet';
import { ReceiptDetailSheet } from './receipt-detail-sheet';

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

  const [detailId, setDetailId] = useState<number | null>(null);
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

  const detail = receipts.find((r) => r.id === detailId);

  const grandTotalAmount = useMemo(
    () =>
      filteredReceipts.reduce(
        (sum, r) => sum + r.lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0),
        0,
      ),
    [filteredReceipts],
  );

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
            {tr('Ghi nhận chứng từ nhập kho bất biến và tra cứu chi tiết 3 cấp (Phiếu → Mẫu ấn chỉ → Dải seri).')}{' '}
            {tr('Nhấp đúp vào một dòng để xem chi tiết.')}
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
                  const totalAmount = receipt.lines.reduce(
                    (sum, l) => sum + l.quantity * l.unitPrice,
                    0,
                  );

                  return (
                    <DetailTableRow
                      key={receipt.id}
                      data-testid="receipt-row"
                      onOpenDetail={() => setDetailId(receipt.id)}
                    >
                      <TableCell className="font-mono font-semibold">
                        {receipt.code}
                      </TableCell>
                      <TableCell>{receipt.receivedOn}</TableCell>
                      <TableCell>
                        {getCustodianShortLabel(receipt.receivingCustodianId)}
                      </TableCell>
                      <TableCell>{receipt.recordedBy}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {receipt.attachmentRef || '—'}
                      </TableCell>
                      <TableCell className="text-right">{receipt.lines.length}</TableCell>
                      <TableCell className="text-right font-medium">
                        {formatCurrency(totalAmount)}
                      </TableCell>
                    </DetailTableRow>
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

      {detail ? (
        <ReceiptDetailSheet receipt={detail} templateById={templateById} onClose={() => setDetailId(null)} />
      ) : null}

      <CreateReceiptSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        templates={templates}
        batches={batches}
      />
    </div>
  );
}
