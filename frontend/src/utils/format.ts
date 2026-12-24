import { getLocale } from '@/i18n/translate';

export function formatNumber(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return '—';
  return new Intl.NumberFormat(getLocale()).format(value);
}

export function formatCurrency(value: number | null | undefined, currency = 'VND'): string {
  if (value == null || Number.isNaN(value)) return '—';
  return `${formatNumber(value)} ${currency}`;
}

export function formatDateTime(iso: string | null | undefined): string {
  const date = parseTimestamp(iso);
  return date ? date.toLocaleString(getLocale()) : '—';
}

export function formatTime(iso: string | null | undefined): string {
  const date = parseTimestamp(iso);
  return date ? date.toLocaleTimeString(getLocale()) : '—';
}

function parseTimestamp(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}
