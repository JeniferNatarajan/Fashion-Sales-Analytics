import { AlertCircle, ArrowDownRight, ArrowUpRight, Minus, RefreshCw } from 'lucide-react';
import { fmtSignedPercent } from '../lib/format.js';

export function LoadingBlock({ label = 'Loading analytics…', rows = 3 }) {
  return (
    <div className="loading-block" role="status" aria-live="polite">
      <div className="skeleton skeleton-title" />
      <div className="skeleton-rows">
        {Array.from({ length: rows }).map((_, index) => (
          <div
            className="skeleton skeleton-row"
            key={index}
            style={{ animationDelay: `${index * 120}ms`, width: `${100 - index * 8}%` }}
          />
        ))}
      </div>
      <span className="loading-label">
        <RefreshCw size={14} className="spin" /> {label}
      </span>
    </div>
  );
}

export function ErrorBlock({ message, onRetry, title = 'Something went wrong' }) {
  return (
    <div className="state-block state-error" role="alert">
      <span className="state-icon state-icon-error">
        <AlertCircle size={24} />
      </span>
      <h3>{title}</h3>
      <p>{message}</p>
      {onRetry && (
        <button type="button" className="btn btn-primary btn-sm" onClick={onRetry}>
          <RefreshCw size={15} /> Try again
        </button>
      )}
    </div>
  );
}

export function EmptyBlock({ icon: Icon, title, message, action, tone = 'violet' }) {
  return (
    <div className={`state-block state-${tone}`}>
      {Icon && (
        <span className="state-icon">
          <Icon size={24} />
        </span>
      )}
      <h3>{title}</h3>
      {message && <p>{message}</p>}
      {action}
    </div>
  );
}

/** Small coloured pill used for product status and recommendation priority. */
export function StatusBadge({ status }) {
  const normalized = String(status || '').toLowerCase();
  let tone = 'neutral';
  if (normalized === 'healthy' || normalized === 'low') tone = 'green';
  else if (normalized === 'loss-making' || normalized === 'high') tone = 'red';
  else if (normalized === 'low margin' || normalized === 'medium') tone = 'amber';
  else if (normalized.startsWith('increase')) tone = 'green';
  else if (normalized.startsWith('reduce')) tone = 'amber';
  else if (normalized.startsWith('review')) tone = 'red';
  else if (normalized.startsWith('maintain')) tone = 'violet';

  return <span className={`badge badge-${tone}`}>{status}</span>;
}

/** Month-over-month change pill with direction arrow. */
export function DeltaPill({ value, unit = '%', digits = 1, label = 'vs previous month', neutralUp = false }) {
  const number = Number(value);
  const hasValue = value !== null && value !== undefined && Number.isFinite(number);
  if (!hasValue) {
    return (
      <span className="delta-pill delta-flat">
        <Minus size={13} />
        <span>No prior month</span>
      </span>
    );
  }
  const direction = number > 0 ? 'up' : number < 0 ? 'down' : 'flat';
  const good = direction === 'flat' ? 'flat' : neutralUp ? 'flat' : (number > 0 ? 'good' : 'bad');
  const Icon = direction === 'up' ? ArrowUpRight : direction === 'down' ? ArrowDownRight : Minus;
  const text = unit === 'pts' ? `${fmtSignedPercent(number, digits).replace('%', '')} pts` : fmtSignedPercent(number, digits);

  return (
    <span className={`delta-pill delta-${good}`} title={label}>
      <Icon size={13} />
      <span>{text}</span>
    </span>
  );
}
