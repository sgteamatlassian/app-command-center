import type { Currency } from '@shared/types';

export function money(value: number, currency: Currency, compact = false): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: compact || Math.abs(value) >= 1000 ? 0 : 2,
    notation: compact ? 'compact' : 'standard',
  }).format(value);
}

export function pct(value: number | null): string {
  if (value === null) return '—';
  return `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;
}

export function daysLabel(days: number | null | undefined): string {
  if (days === null || days === undefined) return '';
  if (days <= 0) return days === 0 ? 'Expires today' : `Expired ${-days}d ago`;
  return `${days} day${days === 1 ? '' : 's'} left`;
}

export function daysTone(days: number | null | undefined): string {
  if (days === null || days === undefined) return 'muted';
  if (days <= 30) return 'delta-up';
  if (days <= 60) return 'warn-text';
  return 'muted';
}
