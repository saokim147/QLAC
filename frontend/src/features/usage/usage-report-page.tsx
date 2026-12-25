import { useMemo } from 'react';
import { getRouteApi } from '@tanstack/react-router';
import { ChartColumn, Download, Printer } from 'lucide-react';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { DatePicker } from '@/components/shared/date-picker';
import { FilterSelect } from '@/components/shared/filter-select';
import { StatusFooter } from '@/components/shared/status-footer';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useActiveCustodianId } from '@/hooks/auth';
import { useAllCertificateTemplates } from '@/hooks/catalog';
import { useUsageReport } from '@/hooks/custody';
import { useTranslate, type PlainMessageKey } from '@/i18n/translate';
import { CUSTODIANS, getCustodianShortLabel, getPackagingUnitName } from '@/reference-data';
import type { UsageReportRow } from '@/types/custody';
import { downloadCsv } from '@/utils/csv';
import { todayIsoDate } from '@/utils/date';
import { formatNumber } from '@/utils/format';
import { toUsageReportQuery, type UsageReportSearch } from './usage-report-search';

const route = getRouteApi('/usage-report');

const FIGURES: ReadonlyArray<{ key: keyof UsageReportRow; label: PlainMessageKey }> = [
  { key: 'opening', label: 'Tồn đầu kỳ' },
  { key: 'received', label: 'Nhận trong kỳ' },
  { key: 'recalledFromBelow', label: 'Thu hồi từ cấp dưới' },
  { key: 'allocatedDown', label: 'Cấp cho cấp dưới' },
  { key: 'returnedUp', label: 'Trả cấp trên' },
  { key: 'issued', label: 'Phát hành trong kỳ' },
  { key: 'closing', label: 'Tồn cuối kỳ' },
];

export function UsageReportPage() {
  const tr = useTranslate();
  const navigate = route.useNavigate();
  const query = toUsageReportQuery(route.useSearch(), useActiveCustodianId(), todayIsoDate());
  const isPeriodValid = query.from <= query.to;
  const changeSearch = (change: UsageReportSearch) =>
    navigate({ search: { ...query, ...change }, replace: true });

  const reportQuery = useUsageReport(query);
  const templatesQuery = useAllCertificateTemplates();
  const templateById = useMemo(
    () => new Map((templatesQuery.data ?? []).map((t) => [t.id, t])),
    [templatesQuery.data],
  );
  const rows = (isPeriodValid && reportQuery.data?.rows) || [];
  const isReady = isPeriodValid && !reportQuery.isPending && !templatesQuery.isPending && !reportQuery.error;

  const custodianItems = CUSTODIANS.map((c) => ({ value: String(c.id), label: c.shortLabel }));
  const templateLabel = (id: number) => {
    const template = templateById.get(id);
    return template ? `${template.code} v${template.version}` : `#${id}`;
  };
  const unitName = (id: number) => {
    const template = templateById.get(id);
    return template?.certificateDetail?.trackingMode === 'SERIALIZED'
      ? tr('seri')
      : getPackagingUnitName(template?.managementUnitId);
  };

  const handleExportCsv = () =>
    downloadCsv(
      `tinh-hinh-su-dung-${query.custodianId}-${query.from}-${query.to}.csv`,
      [
        tr('Từ ngày'),
        tr('Đến ngày'),
        tr('Đơn vị'),
        tr('Mã mẫu'),
        tr('Tên mẫu'),
        tr('Đơn vị tính'),
        ...FIGURES.map((figure) => tr(figure.label)),
      ],
      rows.map((row) => [
        query.from,
        query.to,
        getCustodianShortLabel(row.custodianId),
        templateLabel(row.templateId),
        templateById.get(row.templateId)?.name,
        unitName(row.templateId),
        ...FIGURES.map((figure) => row[figure.key]),
      ]),
    );

  const renderGrid = () => {
    if (!isPeriodValid || reportQuery.error) return null;
    if (!isReady) return <Skeleton className="h-20 w-full" />;
    if (rows.length === 0) {
      return (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ChartColumn />
            </EmptyMedia>
            <EmptyTitle>{tr('Không có ấn chỉ trong kỳ này')}</EmptyTitle>
            <EmptyDescription>
              {tr('Đơn vị này và các cấp dưới không nắm giữ hay luân chuyển ấn chỉ nào trong kỳ.')}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      );
    }

    return (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{tr('Đơn vị')}</TableHead>
            <TableHead>{tr('Mẫu ấn chỉ')}</TableHead>
            <TableHead>{tr('Đơn vị tính')}</TableHead>
            {FIGURES.map((figure) => (
              <TableHead key={figure.key} className="text-right whitespace-normal">
                {tr(figure.label)}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, index) => (
            <TableRow key={`${row.custodianId}-${row.templateId}`} data-testid="usage-row">
              <TableCell className="text-xs font-medium">
                {rows[index - 1]?.custodianId === row.custodianId ? null : getCustodianShortLabel(row.custodianId)}
              </TableCell>
              <TableCell className="text-xs whitespace-normal">
                <strong>{templateLabel(row.templateId)}</strong>
                <p className="text-muted-foreground">{templateById.get(row.templateId)?.name}</p>
              </TableCell>
              <TableCell className="text-xs">{unitName(row.templateId)}</TableCell>
              {FIGURES.map((figure) => (
                <TableCell key={figure.key} className="text-right font-mono text-xs tabular-nums">
                  {formatNumber(row[figure.key])}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{tr('Báo cáo tình hình sử dụng ấn chỉ')}</h1>
          <p className="text-sm text-muted-foreground print:hidden">
            {tr('Số đầu kỳ, nhập, xuất, đã phát hành và còn lại của đơn vị và các cấp dưới, theo từng mẫu.')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <Button variant="outline" disabled={!isReady} onClick={() => window.print()}>
            <Printer data-icon="inline-start" />
            {tr('In báo cáo')}
          </Button>
          <Button variant="outline" disabled={!isReady} onClick={handleExportCsv}>
            <Download data-icon="inline-start" />
            {tr('Xuất CSV')}
          </Button>
        </div>
      </div>

      <ApiErrorBanner error={reportQuery.error ?? templatesQuery.error} />

      <Card className="print:hidden">
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field>
            <FieldLabel>{tr('Đơn vị và các cấp dưới')}</FieldLabel>
            <FilterSelect
              label={tr('Đơn vị và các cấp dưới')}
              items={custodianItems}
              value={String(query.custodianId)}
              onChange={(value) => changeSearch({ custodianId: Number(value) })}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="usage-from">{tr('Từ ngày')}</FieldLabel>
            <DatePicker id="usage-from" value={query.from} onValueChange={(from) => changeSearch({ from })} />
          </Field>
          <Field data-invalid={!isPeriodValid || undefined}>
            <FieldLabel htmlFor="usage-to">{tr('Đến ngày')}</FieldLabel>
            <DatePicker id="usage-to" value={query.to} onValueChange={(to) => changeSearch({ to })} />
            {isPeriodValid ? null : <FieldError>{tr('Đến ngày không được trước Từ ngày.')}</FieldError>}
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>
            {getCustodianShortLabel(query.custodianId)}
            {' — '}
            {tr('Kỳ báo cáo: {from} đến {to}', { from: query.from, to: query.to })}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {renderGrid()}
          <StatusFooter
            left={tr(
              'Số phát hành lấy từ khai báo phát sinh tạm thời, chưa phải số quyết toán. Ấn chỉ đang giao nhận vẫn tính vào tồn của đơn vị giao.',
            )}
          />
        </CardContent>
      </Card>
    </div>
  );
}
