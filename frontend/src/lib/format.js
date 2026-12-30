/**
 * Formatting helpers shared by every page.
 */

const currencyWhole = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

const currencyCents = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const compactCurrency = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1,
});

const compactNumber = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

const integer = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

export function fmtCurrency(value, { cents = false, compact = false } = {}) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '$0';
  if (compact) return compactCurrency.format(number);
  return cents ? currencyCents.format(number) : currencyWhole.format(number);
}

export function fmtNumber(value, { compact = false } = {}) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '0';
  return compact ? compactNumber.format(number) : integer.format(Math.round(number));
}

export function fmtPercent(value, { digits = 1, sign = false } = {}) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '—';
  const formatted = `${Math.abs(number).toFixed(digits)}%`;
  if (number < 0) return `−${formatted}`;
  if (sign && number > 0) return `+${formatted}`;
  return formatted;
}

export function fmtSignedPercent(value, digits = 1) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '—';
  const sign = number > 0 ? '+' : number < 0 ? '−' : '';
  return `${sign}${Math.abs(number).toFixed(digits)}%`;
}

export function fmtDate(value, { month = 'short' } = {}) {
  if (!value) return '—';
  const raw = String(value).length <= 10 ? `${value}T00:00:00` : value;
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString('en-US', { day: '2-digit', month, year: 'numeric' });
}

export function fmtDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString('en-US', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function fmtFileSize(bytes) {
  const number = Number(bytes) || 0;
  if (number < 1024) return `${number} B`;
  if (number < 1024 * 1024) return `${(number / 1024).toFixed(1)} KB`;
  return `${(number / (1024 * 1024)).toFixed(2)} MB`;
}

export const CHART_COLORS = [
  '#7c3aed',
  '#a78bfa',
  '#f472b6',
  '#60a5fa',
  '#2dd4bf',
  '#fbbf24',
  '#fb7185',
  '#818cf8',
  '#c084fc',
  '#34d399',
];

export const CHART_FONT = "'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', system-ui, sans-serif";
