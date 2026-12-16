export function formatNumber(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return '—';
  return new Intl.NumberFormat('vi-VN').format(value);
}

export function formatCurrency(value: number | null | undefined, currency = 'VND'): string {
  if (value == null || Number.isNaN(value)) return '—';
  return `${new Intl.NumberFormat('vi-VN').format(value)} ${currency}`;
}
