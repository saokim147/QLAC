import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { DatePicker } from '@/components/shared/date-picker';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Spinner } from '@/components/ui/spinner';
import { useWorkspace } from '@/context/workspace-context';
import { ApiClientError } from '@/api/client';
import { useRecordStockReceipt } from '@/hooks/custody';
import {
  CUSTODIANS,
  getCustodianShortLabel,
  getSerialSchema,
  PACKAGING_UNITS,
} from '@/reference-data';
import type { PrintBatch, PublicationTemplate } from '@/types/catalog';
import type { RecordStockReceiptRequest } from '@/types/custody';
import { todayIsoDate } from '@/utils/date';
import { formatNumber } from '@/utils/format';
import {
  checkSerialDivisibility,
  describeSerialPattern,
  parseSerialRange,
} from '@/utils/serial-range';

interface CreateReceiptSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  templates: PublicationTemplate[];
  batches: PrintBatch[];
}

interface ReceiptLineDraft {
  key: number;
  printBatchId: string;
  templateId: string;
  quantity: string;
  packagingUnitId: string;
  unitPrice: string;
  serialFrom: string;
  serialTo: string;
}

function createEmptyLine(key: number, activeTemplates: PublicationTemplate[]): ReceiptLineDraft {
  const first = activeTemplates[0];
  const isQty = first?.certificateDetail?.trackingMode === 'QUANTITY';
  return {
    key,
    printBatchId: '',
    templateId: first ? String(first.id) : '',
    quantity: '1',
    packagingUnitId: first
      ? String(isQty ? first.managementUnitId : first.distributionUnitId)
      : '1',
    unitPrice: '0',
    serialFrom: '',
    serialTo: '',
  };
}

export function CreateReceiptSheet({
  open,
  onOpenChange,
  templates,
  batches,
}: CreateReceiptSheetProps) {
  const { activeCustodianId, activeUser } = useWorkspace();
  const recordStockReceipt = useRecordStockReceipt();
  const activeTemplates = templates.filter((t) => t.status === 'ACTIVE');

  const [code, setCode] = useState('');
  const [receivingCustodianId, setReceivingCustodianId] = useState(String(activeCustodianId));
  const [receivedOn, setReceivedOn] = useState(todayIsoDate());
  const [recordedBy, setRecordedBy] = useState(activeUser);
  const [attachmentRef, setAttachmentRef] = useState('');
  const [lines, setLines] = useState<ReceiptLineDraft[]>([]);
  const [nextLineKey, setNextLineKey] = useState(2);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (open) {
      setCode('');
      setReceivingCustodianId(String(activeCustodianId));
      setReceivedOn(todayIsoDate());
      setRecordedBy(activeUser);
      setAttachmentRef('');
      setLines([createEmptyLine(1, activeTemplates)]);
      setNextLineKey(2);
      setSubmitError(null);
      setFieldErrors({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activeCustodianId, activeUser]);

  const templateById = new Map(templates.map((t) => [String(t.id), t]));
  const batchById = new Map(batches.map((b) => [String(b.id), b]));

  const custodianItems = CUSTODIANS.map((c) => ({ value: String(c.id), label: c.shortLabel }));
  const unitItems = PACKAGING_UNITS.map((u) => ({ value: String(u.id), label: u.name }));
  const templateItems = [
    { value: '', label: '— Chọn mẫu ấn chỉ —' },
    ...activeTemplates.map((t) => ({
      value: String(t.id),
      label: `${t.code} v${t.version} — ${t.name} (${t.certificateDetail?.trackingMode ?? ''})`,
    })),
  ];
  const batchItems = [
    { value: '', label: '— Không liên kết lô in —' },
    ...batches
      .filter((b) => {
        const tpl = b.templateId != null ? templateById.get(String(b.templateId)) : undefined;
        return !tpl || tpl.status === 'ACTIVE';
      })
      .map((b) => {
        const tpl = b.templateId != null ? templateById.get(String(b.templateId)) : undefined;
        const range = b.serialFrom && b.serialTo ? ` [${b.serialFrom}..${b.serialTo}]` : '';
        return {
          value: String(b.id),
          label: `Lô #${b.id} · ${tpl?.code ?? 'N/A'} (${formatNumber(b.quantity)})${range}`,
        };
      }),
  ];

  const updateLine = (key: number, updater: (line: ReceiptLineDraft) => ReceiptLineDraft) => {
    setLines((prev) => prev.map((line) => (line.key === key ? updater(line) : line)));
  };

  const handleSelectBatch = (lineKey: number, batchIdStr: string) => {
    const batch = batchById.get(batchIdStr);
    updateLine(lineKey, (line) => {
      if (!batch) {
        return { ...line, printBatchId: '' };
      }
      const tpl = batch.templateId != null ? templateById.get(String(batch.templateId)) : undefined;
      const isQty = tpl?.certificateDetail?.trackingMode === 'QUANTITY';
      return {
        ...line,
        printBatchId: batchIdStr,
        templateId: batch.templateId != null ? String(batch.templateId) : line.templateId,
        quantity: String(batch.quantity),
        packagingUnitId: isQty && tpl ? String(tpl.managementUnitId) : String(batch.quantityUnitId),
        unitPrice: String(batch.unitCost),
        serialFrom: isQty ? '' : (batch.serialFrom ?? ''),
        serialTo: isQty ? '' : (batch.serialTo ?? ''),
      };
    });
  };

  const handleSelectTemplate = (lineKey: number, templateIdStr: string) => {
    const tpl = templateById.get(templateIdStr);
    const isQty = tpl?.certificateDetail?.trackingMode === 'QUANTITY';
    updateLine(lineKey, (line) => ({
      ...line,
      templateId: templateIdStr,
      packagingUnitId: tpl
        ? String(isQty ? tpl.managementUnitId : tpl.distributionUnitId)
        : line.packagingUnitId,
      serialFrom: isQty ? '' : line.serialFrom,
      serialTo: isQty ? '' : line.serialTo,
    }));
  };

  const handleAddLine = () => {
    setLines((prev) => [...prev, createEmptyLine(nextLineKey, activeTemplates)]);
    setNextLineKey((k) => k + 1);
  };

  const handleRemoveLine = (key: number) => {
    setLines((prev) => (prev.length > 1 ? prev.filter((l) => l.key !== key) : prev));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError(null);
    setFieldErrors({});

    const payload: RecordStockReceiptRequest = {
      code,
      receivingCustodianId: Number(receivingCustodianId),
      receivedOn,
      recordedBy,
      attachmentRef: attachmentRef || null,
      lines: lines.map((line) => {
        const tpl = templateById.get(line.templateId);
        const isQty = tpl?.certificateDetail?.trackingMode === 'QUANTITY';
        return {
          templateId: line.templateId !== '' ? Number(line.templateId) : 0,
          quantity: line.quantity.trim() === '' ? 0 : Number(line.quantity),
          packagingUnitId: Number(line.packagingUnitId),
          unitPrice: line.unitPrice.trim() === '' ? -1 : Number(line.unitPrice),
          printBatchId: line.printBatchId !== '' ? Number(line.printBatchId) : null,
          serialFrom: isQty ? null : line.serialFrom,
          serialTo: isQty ? null : line.serialTo,
        };
      }),
    };

    try {
      const id = await recordStockReceipt.mutateAsync(payload);
      toast.success(`Đã ghi nhận phiếu nhập kho ${payload.code} (#${id}).`);
      onOpenChange(false);
    } catch (err) {
      setSubmitError(err);
      if (err instanceof ApiClientError) {
        setFieldErrors(err.fieldErrors);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col overflow-y-auto sm:max-w-3xl">
        <SheetHeader>
          <SheetTitle>Ghi nhận phiếu nhập kho ấn chỉ</SheetTitle>
          <SheetDescription>
            Phiếu nhập kho sau khi ghi nhận là bất biến và cộng thẳng vào tồn kho khả dụng của đơn
            vị nhận.
          </SheetDescription>
        </SheetHeader>

        <form onSubmit={handleSubmit} noValidate className="flex flex-1 flex-col gap-4 px-4 pb-4">
          <ApiErrorBanner error={submitError} />

          <FieldGroup>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field data-invalid={Boolean(fieldErrors.code) || undefined}>
                <FieldLabel htmlFor="receipt-code">Mã phiếu nhập *</FieldLabel>
                <Input
                  id="receipt-code"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  aria-invalid={Boolean(fieldErrors.code) || undefined}
                  placeholder="VD: PN250001"
                />
                {fieldErrors.code ? <FieldError>{fieldErrors.code}</FieldError> : null}
              </Field>

              <Field data-invalid={Boolean(fieldErrors.receivingCustodianId) || undefined}>
                <FieldLabel>Đơn vị nhận kho *</FieldLabel>
                <Select
                  items={custodianItems}
                  value={receivingCustodianId}
                  onValueChange={(v) => v && setReceivingCustodianId(v)}
                >
                  <SelectTrigger aria-label="Đơn vị nhận kho" className="w-full">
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
                {fieldErrors.receivingCustodianId ? (
                  <FieldError>{fieldErrors.receivingCustodianId}</FieldError>
                ) : null}
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Field data-invalid={Boolean(fieldErrors.receivedOn) || undefined}>
                <FieldLabel htmlFor="receipt-date">Ngày nhận *</FieldLabel>
                <DatePicker
                  id="receipt-date"
                  value={receivedOn}
                  onValueChange={setReceivedOn}
                  aria-invalid={Boolean(fieldErrors.receivedOn) || undefined}
                />
                {fieldErrors.receivedOn ? <FieldError>{fieldErrors.receivedOn}</FieldError> : null}
              </Field>

              <Field data-invalid={Boolean(fieldErrors.recordedBy) || undefined}>
                <FieldLabel htmlFor="receipt-recorded-by">Người ghi nhận *</FieldLabel>
                <Input
                  id="receipt-recorded-by"
                  value={recordedBy}
                  onChange={(e) => setRecordedBy(e.target.value)}
                  aria-invalid={Boolean(fieldErrors.recordedBy) || undefined}
                />
                {fieldErrors.recordedBy ? <FieldError>{fieldErrors.recordedBy}</FieldError> : null}
              </Field>

              <Field>
                <FieldLabel htmlFor="receipt-attachment">Số chứng từ đính kèm</FieldLabel>
                <Input
                  id="receipt-attachment"
                  value={attachmentRef}
                  onChange={(e) => setAttachmentRef(e.target.value)}
                  placeholder="VD: BBGN-01/2025"
                />
              </Field>
            </div>
          </FieldGroup>

          <Separator />

          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Chi tiết dòng nhập ({lines.length})</h2>
            <Button type="button" variant="outline" size="sm" onClick={handleAddLine}>
              <Plus data-icon="inline-start" />
              Thêm dòng
            </Button>
          </div>

          <div className="flex flex-col gap-4">
            {lines.map((line, index) => {
              const tpl = templateById.get(line.templateId);
              const isQty = tpl?.certificateDetail?.trackingMode === 'QUANTITY';
              const isSerialized = tpl?.certificateDetail?.trackingMode === 'SERIALIZED';
              const schema = getSerialSchema(tpl?.certificateDetail?.serialSchemaId);
              const branchMismatch =
                tpl?.ownershipScope === 'BRANCH_LOCKED' &&
                tpl.ownerUnitId != null &&
                String(tpl.ownerUnitId) !== receivingCustodianId;

              const parsedRange =
                isSerialized && schema && (line.serialFrom || line.serialTo)
                  ? parseSerialRange(line.serialFrom, line.serialTo, schema)
                  : null;
              const divCheck =
                parsedRange?.ok && line.quantity
                  ? checkSerialDivisibility(parsedRange.value.serialCount, Number(line.quantity))
                  : null;

              const linePrefix = `lines[${index}]`;

              return (
                <div
                  key={line.key}
                  data-testid={`receipt-line-${index}`}
                  className="flex flex-col gap-3 rounded-lg border bg-card p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold">Dòng #{index + 1}</span>
                      {tpl?.certificateDetail ? (
                        <Badge variant="outline" className="text-xs">
                          {tpl.certificateDetail.trackingMode}
                        </Badge>
                      ) : null}
                    </div>
                    {lines.length > 1 ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => handleRemoveLine(line.key)}
                      >
                        <Trash2 data-icon="inline-start" />
                        Xóa dòng
                      </Button>
                    ) : null}
                  </div>

                  {branchMismatch && tpl ? (
                    <Alert variant="destructive" data-testid={`branch-lock-warning-${index}`}>
                      <AlertTriangle />
                      <AlertTitle>Cảnh báo khóa đơn vị (BRANCH_LOCKED)</AlertTitle>
                      <AlertDescription>
                        Mẫu {tpl.code} chỉ được nhập kho bởi{' '}
                        <strong>{getCustodianShortLabel(tpl.ownerUnitId)}</strong>. Máy chủ sẽ từ
                        chối nếu nhập cho đơn vị khác.
                      </AlertDescription>
                    </Alert>
                  ) : null}

                  <FieldGroup>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <Field>
                        <FieldLabel>Chọn từ Lô in (tự động điền)</FieldLabel>
                        <Select
                          items={batchItems}
                          value={line.printBatchId}
                          onValueChange={(v) => handleSelectBatch(line.key, v ?? '')}
                        >
                          <SelectTrigger
                            aria-label={`Lô in dòng ${index + 1}`}
                            className="w-full"
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent alignItemWithTrigger={false}>
                            <SelectGroup>
                              {batchItems.map((i) => (
                                <SelectItem key={i.value || 'empty'} value={i.value}>
                                  {i.label}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                      </Field>

                      <Field
                        data-invalid={Boolean(fieldErrors[`${linePrefix}.templateId`]) || undefined}
                      >
                        <FieldLabel>Mẫu ấn chỉ *</FieldLabel>
                        <Select
                          items={templateItems}
                          value={line.templateId}
                          onValueChange={(v) => handleSelectTemplate(line.key, v ?? '')}
                        >
                          <SelectTrigger
                            aria-label={`Mẫu ấn chỉ dòng ${index + 1}`}
                            className="w-full"
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent alignItemWithTrigger={false}>
                            <SelectGroup>
                              {templateItems.map((i) => (
                                <SelectItem key={i.value || 'empty'} value={i.value}>
                                  {i.label}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                        {fieldErrors[`${linePrefix}.templateId`] ? (
                          <FieldError>{fieldErrors[`${linePrefix}.templateId`]}</FieldError>
                        ) : null}
                      </Field>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <Field
                        data-invalid={Boolean(fieldErrors[`${linePrefix}.quantity`]) || undefined}
                      >
                        <FieldLabel htmlFor={`receipt-qty-${line.key}`}>Số lượng *</FieldLabel>
                        <Input
                          id={`receipt-qty-${line.key}`}
                          aria-label={`Số lượng dòng ${index + 1}`}
                          type="number"
                          min={1}
                          value={line.quantity}
                          onChange={(e) =>
                            updateLine(line.key, (l) => ({ ...l, quantity: e.target.value }))
                          }
                          aria-invalid={Boolean(fieldErrors[`${linePrefix}.quantity`]) || undefined}
                        />
                        {fieldErrors[`${linePrefix}.quantity`] ? (
                          <FieldError>{fieldErrors[`${linePrefix}.quantity`]}</FieldError>
                        ) : null}
                      </Field>

                      <Field
                        data-disabled={isQty || undefined}
                        data-invalid={
                          Boolean(fieldErrors[`${linePrefix}.packagingUnitId`]) || undefined
                        }
                      >
                        <FieldLabel>Đơn vị đóng gói *</FieldLabel>
                        <Select
                          items={unitItems}
                          value={line.packagingUnitId}
                          onValueChange={(v) =>
                            v && updateLine(line.key, (l) => ({ ...l, packagingUnitId: v }))
                          }
                          disabled={isQty}
                        >
                          <SelectTrigger
                            aria-label={`Đơn vị đóng gói dòng ${index + 1}`}
                            data-testid={`receipt-unit-${index}`}
                            className="w-full"
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent alignItemWithTrigger={false}>
                            <SelectGroup>
                              {unitItems.map((i) => (
                                <SelectItem key={i.value} value={i.value}>
                                  {i.label}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                        {isQty ? (
                          <FieldDescription>Khóa theo đơn vị quản lý của mẫu QUANTITY.</FieldDescription>
                        ) : null}
                      </Field>

                      <Field
                        data-invalid={Boolean(fieldErrors[`${linePrefix}.unitPrice`]) || undefined}
                      >
                        <FieldLabel htmlFor={`receipt-price-${line.key}`}>Đơn giá *</FieldLabel>
                        <Input
                          id={`receipt-price-${line.key}`}
                          aria-label={`Đơn giá dòng ${index + 1}`}
                          type="number"
                          min={0}
                          step="any"
                          value={line.unitPrice}
                          onChange={(e) =>
                            updateLine(line.key, (l) => ({ ...l, unitPrice: e.target.value }))
                          }
                          aria-invalid={
                            Boolean(fieldErrors[`${linePrefix}.unitPrice`]) || undefined
                          }
                        />
                        {fieldErrors[`${linePrefix}.unitPrice`] ? (
                          <FieldError>{fieldErrors[`${linePrefix}.unitPrice`]}</FieldError>
                        ) : null}
                      </Field>
                    </div>

                    {isSerialized ? (
                      <div className="flex flex-col gap-2 rounded-md bg-muted/40 p-2.5">
                        {schema ? (
                          <p className="text-xs text-muted-foreground">
                            Quy cách seri:{' '}
                            <span className="font-mono font-medium">
                              {describeSerialPattern(schema)}
                            </span>
                          </p>
                        ) : null}
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <Field
                            data-invalid={
                              Boolean(fieldErrors[`${linePrefix}.serialFrom`]) || undefined
                            }
                          >
                            <FieldLabel htmlFor={`receipt-sfrom-${line.key}`}>Từ seri *</FieldLabel>
                            <Input
                              id={`receipt-sfrom-${line.key}`}
                              aria-label={`Từ seri dòng ${index + 1}`}
                              value={line.serialFrom}
                              onChange={(e) =>
                                updateLine(line.key, (l) => ({ ...l, serialFrom: e.target.value }))
                              }
                              aria-invalid={
                                Boolean(fieldErrors[`${linePrefix}.serialFrom`]) || undefined
                              }
                              placeholder={schema?.example ?? '250000001'}
                            />
                            {fieldErrors[`${linePrefix}.serialFrom`] ? (
                              <FieldError>{fieldErrors[`${linePrefix}.serialFrom`]}</FieldError>
                            ) : null}
                          </Field>

                          <Field
                            data-invalid={
                              Boolean(fieldErrors[`${linePrefix}.serialTo`]) || undefined
                            }
                          >
                            <FieldLabel htmlFor={`receipt-sto-${line.key}`}>Đến seri *</FieldLabel>
                            <Input
                              id={`receipt-sto-${line.key}`}
                              aria-label={`Đến seri dòng ${index + 1}`}
                              value={line.serialTo}
                              onChange={(e) =>
                                updateLine(line.key, (l) => ({ ...l, serialTo: e.target.value }))
                              }
                              aria-invalid={
                                Boolean(fieldErrors[`${linePrefix}.serialTo`]) || undefined
                              }
                              placeholder={schema?.example ?? '250002000'}
                            />
                            {fieldErrors[`${linePrefix}.serialTo`] ? (
                              <FieldError>{fieldErrors[`${linePrefix}.serialTo`]}</FieldError>
                            ) : null}
                          </Field>
                        </div>

                        {parsedRange && !parsedRange.ok ? (
                          <p className="text-xs text-destructive">{parsedRange.error}</p>
                        ) : null}
                        {divCheck ? (
                          <p
                            className={
                              divCheck.valid
                                ? 'text-xs text-muted-foreground'
                                : 'text-xs text-destructive'
                            }
                          >
                            {divCheck.valid
                              ? `Số seri: ${formatNumber(divCheck.serialCount)} tờ (${formatNumber(divCheck.sheetsPerUnit)} tờ / đơn vị).`
                              : divCheck.reason}
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                  </FieldGroup>
                </div>
              );
            })}
          </div>

          <SheetFooter className="mt-auto px-0 pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Hủy
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? <Spinner data-icon="inline-start" /> : null}
              Ghi nhận nhập kho
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
