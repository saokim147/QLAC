import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Split, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { ApiErrorBanner } from '@/components/shared/api-error-banner';
import { DatePicker } from '@/components/shared/date-picker';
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
import { useWorkspace, type AllocateDraftPrefill } from '@/context/workspace-context';
import { api, ApiClientError } from '@/lib/api';
import {
  CUSTODIANS,
  formatNumber,
  getPackagingUnitName,
  getSerialSchema,
  PACKAGING_UNITS,
  todayIsoDate,
} from '@/lib/reference-data';
import {
  checkSerialDivisibility,
  describeSerialPattern,
  parseSerialRange,
  splitMultiSerialRanges,
} from '@/lib/serial-range';
import type { CreateAllocationRequest, CustodianStock, PublicationTemplate } from '@/lib/types';

interface CreateAllocationSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  templates: PublicationTemplate[];
  prefill: AllocateDraftPrefill | null;
  onSaved: () => Promise<void>;
}

interface AllocationLineDraft {
  key: number;
  templateId: string;
  quantity: string;
  packagingUnitId: string;
  serialFrom: string;
  serialTo: string;
  multiRangeText: string;
  multiRangeError: string | null;
}

function createEmptyLine(
  key: number,
  activeTemplates: PublicationTemplate[],
  prefill?: AllocateDraftPrefill | null,
): AllocationLineDraft {
  const tpl =
    (prefill ? activeTemplates.find((t) => t.id === prefill.templateId) : undefined) ??
    activeTemplates[0];
  const isQty = tpl?.certificateDetail?.trackingMode === 'QUANTITY';
  return {
    key,
    templateId: tpl ? String(tpl.id) : '',
    quantity: '1',
    packagingUnitId: tpl
      ? String(isQty ? tpl.managementUnitId : tpl.distributionUnitId)
      : '1',
    serialFrom: isQty ? '' : (prefill?.serialFrom ?? ''),
    serialTo: isQty ? '' : (prefill?.serialTo ?? ''),
    multiRangeText: '',
    multiRangeError: null,
  };
}

function pickDefaultRecipient(fromId: number): string {
  const other = CUSTODIANS.find((c) => c.id !== fromId);
  return other ? String(other.id) : '2';
}

export function CreateAllocationSheet({
  open,
  onOpenChange,
  templates,
  prefill,
  onSaved,
}: CreateAllocationSheetProps) {
  const { activeCustodianId, activeUser, refreshPendingCount } = useWorkspace();
  const activeTemplates = templates.filter((t) => t.status === 'ACTIVE');

  const [code, setCode] = useState('');
  const [fromCustodianId, setFromCustodianId] = useState(String(activeCustodianId));
  const [toCustodianId, setToCustodianId] = useState(pickDefaultRecipient(activeCustodianId));
  const [allocatedOn, setAllocatedOn] = useState(todayIsoDate());
  const [recordedBy, setRecordedBy] = useState(activeUser);
  const [receivingAgentCode, setReceivingAgentCode] = useState('');
  const [lines, setLines] = useState<AllocationLineDraft[]>([]);
  const [nextLineKey, setNextLineKey] = useState(2);

  const [senderStock, setSenderStock] = useState<CustodianStock | null>(null);
  const [loadingStock, setLoadingStock] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (open) {
      const initialFrom = prefill?.fromCustodianId ?? activeCustodianId;
      setCode('');
      setFromCustodianId(String(initialFrom));
      setToCustodianId(pickDefaultRecipient(initialFrom));
      setAllocatedOn(todayIsoDate());
      setRecordedBy(activeUser);
      setReceivingAgentCode('');
      setLines([createEmptyLine(1, activeTemplates, prefill)]);
      setNextLineKey(2);
      setSubmitError(null);
      setFieldErrors({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, prefill, activeCustodianId, activeUser]);

  useEffect(() => {
    if (!open || activeTemplates.length === 0) return;
    setLines((prev) => {
      if (prev.length === 1 && prev[0].templateId === '') {
        return [createEmptyLine(prev[0].key, activeTemplates, prefill)];
      }
      return prev;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activeTemplates.length, prefill]);

  useEffect(() => {
    if (!open || !fromCustodianId) return;
    let cancelled = false;
    setLoadingStock(true);
    api
      .getCustodianStock(Number(fromCustodianId))
      .then((data) => {
        if (!cancelled) setSenderStock(data);
      })
      .catch(() => {
        if (!cancelled) setSenderStock(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingStock(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, fromCustodianId]);

  const templateById = new Map(templates.map((t) => [String(t.id), t]));
  const custodianItems = CUSTODIANS.map((c) => ({ value: String(c.id), label: c.shortLabel }));
  const unitItems = PACKAGING_UNITS.map((u) => ({ value: String(u.id), label: u.name }));
  const templateItems = [
    { value: '', label: '— Chọn mẫu ấn chỉ —' },
    ...activeTemplates.map((t) => ({
      value: String(t.id),
      label: `${t.code} v${t.version} — ${t.name} (${t.certificateDetail?.trackingMode ?? ''})`,
    })),
  ];

  const updateLine = (key: number, updater: (l: AllocationLineDraft) => AllocationLineDraft) => {
    setLines((prev) => prev.map((l) => (l.key === key ? updater(l) : l)));
  };

  const handleSelectTemplate = (key: number, templateIdStr: string) => {
    const tpl = templateById.get(templateIdStr);
    const isQty = tpl?.certificateDetail?.trackingMode === 'QUANTITY';
    updateLine(key, (l) => ({
      ...l,
      templateId: templateIdStr,
      packagingUnitId: tpl
        ? String(isQty ? tpl.managementUnitId : tpl.distributionUnitId)
        : l.packagingUnitId,
      serialFrom: isQty ? '' : l.serialFrom,
      serialTo: isQty ? '' : l.serialTo,
      multiRangeError: null,
    }));
  };

  const handleSplitMultiRange = (line: AllocationLineDraft) => {
    const tpl = templateById.get(line.templateId);
    const schema = getSerialSchema(tpl?.certificateDetail?.serialSchemaId);
    if (!schema) return;

    const result = splitMultiSerialRanges(line.multiRangeText, schema);
    if (!result.ok) {
      updateLine(line.key, (l) => ({ ...l, multiRangeError: result.error }));
      return;
    }

    let cursorKey = nextLineKey;
    const expanded: AllocationLineDraft[] = result.ranges.map((r, idx) => ({
      key: idx === 0 ? line.key : cursorKey++,
      templateId: line.templateId,
      quantity: String(r.serialCount),
      packagingUnitId: tpl ? String(tpl.managementUnitId) : line.packagingUnitId,
      serialFrom: r.serialFrom,
      serialTo: r.serialTo,
      multiRangeText: '',
      multiRangeError: null,
    }));

    setNextLineKey(cursorKey);
    setLines((prev) => prev.flatMap((item) => (item.key === line.key ? expanded : [item])));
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

    const payload: CreateAllocationRequest = {
      code,
      fromCustodianId: Number(fromCustodianId),
      toCustodianId: Number(toCustodianId),
      allocatedOn,
      recordedBy,
      receivingAgentCode: receivingAgentCode || null,
      lines: lines.map((line) => {
        const tpl = templateById.get(line.templateId);
        const isQty = tpl?.certificateDetail?.trackingMode === 'QUANTITY';
        return {
          templateId: line.templateId !== '' ? Number(line.templateId) : 0,
          quantity: line.quantity.trim() === '' ? 0 : Number(line.quantity),
          packagingUnitId: Number(line.packagingUnitId),
          serialFrom: isQty ? null : line.serialFrom,
          serialTo: isQty ? null : line.serialTo,
        };
      }),
    };

    try {
      const id = await api.createAllocation(payload);
      toast.success(`Đã lập phiếu cấp phát ${payload.code} (#${id}) — chờ đơn vị nhận xác nhận.`);
      await Promise.all([onSaved(), refreshPendingCount()]);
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
          <SheetTitle>Lập phiếu cấp phát ấn chỉ</SheetTitle>
          <SheetDescription>
            Khóa tồn kho khả dụng của đơn vị cấp sang trạng thái đang giao nhận (IN_TRANSIT) cho đến
            khi đơn vị nhận xác nhận.
          </SheetDescription>
        </SheetHeader>

        <form onSubmit={handleSubmit} noValidate className="flex flex-1 flex-col gap-4 px-4 pb-4">
          <ApiErrorBanner error={submitError} />

          <FieldGroup>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Field data-invalid={Boolean(fieldErrors.code) || undefined}>
                <FieldLabel htmlFor="alloc-code">Mã phiếu cấp phát *</FieldLabel>
                <Input
                  id="alloc-code"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  aria-invalid={Boolean(fieldErrors.code) || undefined}
                  placeholder="VD: CP250001"
                />
                {fieldErrors.code ? <FieldError>{fieldErrors.code}</FieldError> : null}
              </Field>

              <Field data-invalid={Boolean(fieldErrors.fromCustodianId) || undefined}>
                <FieldLabel>Đơn vị cấp *</FieldLabel>
                <Select
                  items={custodianItems}
                  value={fromCustodianId}
                  onValueChange={(v) => v && setFromCustodianId(v)}
                >
                  <SelectTrigger aria-label="Đơn vị cấp" className="w-full">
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
                {fieldErrors.fromCustodianId ? (
                  <FieldError>{fieldErrors.fromCustodianId}</FieldError>
                ) : null}
              </Field>

              <Field data-invalid={Boolean(fieldErrors.toCustodianId) || undefined}>
                <FieldLabel>Cấp cho đơn vị *</FieldLabel>
                <Select
                  items={custodianItems}
                  value={toCustodianId}
                  onValueChange={(v) => v && setToCustodianId(v)}
                >
                  <SelectTrigger aria-label="Cấp cho đơn vị" className="w-full">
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
                {fieldErrors.toCustodianId ? (
                  <FieldError>{fieldErrors.toCustodianId}</FieldError>
                ) : null}
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Field data-invalid={Boolean(fieldErrors.allocatedOn) || undefined}>
                <FieldLabel htmlFor="alloc-date">Ngày cấp phát *</FieldLabel>
                <DatePicker
                  id="alloc-date"
                  value={allocatedOn}
                  onValueChange={setAllocatedOn}
                  aria-invalid={Boolean(fieldErrors.allocatedOn) || undefined}
                />
                {fieldErrors.allocatedOn ? (
                  <FieldError>{fieldErrors.allocatedOn}</FieldError>
                ) : null}
              </Field>

              <Field data-invalid={Boolean(fieldErrors.recordedBy) || undefined}>
                <FieldLabel htmlFor="alloc-recorded-by">Người lập phiếu *</FieldLabel>
                <Input
                  id="alloc-recorded-by"
                  value={recordedBy}
                  onChange={(e) => setRecordedBy(e.target.value)}
                  aria-invalid={Boolean(fieldErrors.recordedBy) || undefined}
                />
                {fieldErrors.recordedBy ? <FieldError>{fieldErrors.recordedBy}</FieldError> : null}
              </Field>

              <Field>
                <FieldLabel htmlFor="alloc-agent-code">Mã đại lý nhận</FieldLabel>
                <Input
                  id="alloc-agent-code"
                  value={receivingAgentCode}
                  onChange={(e) => setReceivingAgentCode(e.target.value)}
                  placeholder="Tùy chọn (VD: DL-AG-01)"
                />
              </Field>
            </div>
          </FieldGroup>

          <Separator />

          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Chi tiết dòng cấp phát ({lines.length})</h2>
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
              const linePrefix = `lines[${index}]`;

              const availableHoldings =
                senderStock?.serialHoldings.filter(
                  (h) => String(h.templateId) === line.templateId && h.status === 'AVAILABLE',
                ) ?? [];
              const availableQtyBalance = senderStock?.quantityBalances.find(
                (b) => String(b.templateId) === line.templateId,
              );

              const parsedRange =
                isSerialized && schema && (line.serialFrom || line.serialTo)
                  ? parseSerialRange(line.serialFrom, line.serialTo, schema)
                  : null;
              const divCheck =
                parsedRange?.ok && line.quantity
                  ? checkSerialDivisibility(parsedRange.value.serialCount, Number(line.quantity))
                  : null;

              return (
                <div
                  key={line.key}
                  data-testid={`alloc-line-${index}`}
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

                  <FieldGroup>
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

                    {/* Sender live available stock helper */}
                    {tpl ? (
                      <div className="flex flex-col gap-1.5 rounded-md border border-dashed bg-muted/30 p-2.5 text-xs">
                        <span className="font-medium text-muted-foreground">
                          Tồn kho khả dụng tại đơn vị cấp:
                        </span>
                        {loadingStock ? (
                          <span className="text-muted-foreground">Đang tải tồn kho...</span>
                        ) : isSerialized ? (
                          availableHoldings.length === 0 ? (
                            <span className="text-muted-foreground">
                              Không có dải seri AVAILABLE nào cho mẫu này.
                            </span>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              {availableHoldings.map((h) => (
                                <Button
                                  key={h.id}
                                  type="button"
                                  size="xs"
                                  variant="secondary"
                                  onClick={() =>
                                    updateLine(line.key, (l) => ({
                                      ...l,
                                      serialFrom: h.serialFrom,
                                      serialTo: h.serialTo,
                                    }))
                                  }
                                >
                                  {h.serialFrom} → {h.serialTo} ({formatNumber(h.seqTo - h.seqFrom + 1)} tờ)
                                </Button>
                              ))}
                            </div>
                          )
                        ) : (
                          <span>
                            Khả dụng:{' '}
                            <strong>
                              {formatNumber(availableQtyBalance?.availableQuantity ?? 0)}{' '}
                              {getPackagingUnitName(tpl.managementUnitId)}
                            </strong>
                          </span>
                        )}
                      </div>
                    ) : null}

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <Field
                        data-invalid={Boolean(fieldErrors[`${linePrefix}.quantity`]) || undefined}
                      >
                        <FieldLabel htmlFor={`alloc-qty-${line.key}`}>Số lượng *</FieldLabel>
                        <Input
                          id={`alloc-qty-${line.key}`}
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
                            data-testid={`alloc-unit-${index}`}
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
                    </div>

                    {isSerialized ? (
                      <div className="flex flex-col gap-2.5 rounded-md bg-muted/40 p-2.5">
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
                            <FieldLabel htmlFor={`alloc-sfrom-${line.key}`}>Từ seri *</FieldLabel>
                            <Input
                              id={`alloc-sfrom-${line.key}`}
                              aria-label={`Từ seri dòng ${index + 1}`}
                              value={line.serialFrom}
                              onChange={(e) =>
                                updateLine(line.key, (l) => ({ ...l, serialFrom: e.target.value }))
                              }
                              aria-invalid={
                                Boolean(fieldErrors[`${linePrefix}.serialFrom`]) || undefined
                              }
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
                            <FieldLabel htmlFor={`alloc-sto-${line.key}`}>Đến seri *</FieldLabel>
                            <Input
                              id={`alloc-sto-${line.key}`}
                              aria-label={`Đến seri dòng ${index + 1}`}
                              value={line.serialTo}
                              onChange={(e) =>
                                updateLine(line.key, (l) => ({ ...l, serialTo: e.target.value }))
                              }
                              aria-invalid={
                                Boolean(fieldErrors[`${linePrefix}.serialTo`]) || undefined
                              }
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

                        <div className="flex flex-col gap-1.5 border-t pt-2">
                          <span className="text-xs text-muted-foreground">
                            Tách nhanh nhiều dải (VD: 250000001-250000010, 250000021-250000030)
                          </span>
                          <div className="flex gap-2">
                            <Input
                              aria-label={`Dán nhiều dải seri dòng ${index + 1}`}
                              placeholder="A-B, C-D hoặc A..B, C..D"
                              value={line.multiRangeText}
                              onChange={(e) =>
                                updateLine(line.key, (l) => ({
                                  ...l,
                                  multiRangeText: e.target.value,
                                  multiRangeError: null,
                                }))
                              }
                            />
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => handleSplitMultiRange(line)}
                            >
                              <Split data-icon="inline-start" />
                              Tách dải
                            </Button>
                          </div>
                          {line.multiRangeError ? (
                            <p className="text-xs text-destructive">{line.multiRangeError}</p>
                          ) : null}
                        </div>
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
              Lập phiếu cấp phát
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
