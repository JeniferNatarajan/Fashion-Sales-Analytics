import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Download,
  FileSpreadsheet,
  FileText,
  RefreshCw,
  Table2,
} from 'lucide-react';
import { useApp } from '../context/AppContext.jsx';
import { downloadReport } from '../lib/api.js';

const REPORT_GROUPS = [
  {
    heading: 'Excel workbook',
    items: [
      {
        type: 'full',
        format: 'xlsx',
        label: 'Full analytics workbook',
        hint: 'Summary, trends, categories, products, forecast, stock & insights',
        icon: FileSpreadsheet,
        featured: true,
      },
    ],
  },
  {
    heading: 'Excel extracts',
    items: [
      { type: 'summary', format: 'xlsx', label: 'Executive summary', hint: 'KPI snapshot + active filters' },
      { type: 'monthly', format: 'xlsx', label: 'Monthly trends', hint: 'Revenue, profit, orders & margin by month' },
      { type: 'products', format: 'xlsx', label: 'Product performance', hint: 'Units, revenue, profit & margin per product' },
      { type: 'forecast', format: 'xlsx', label: 'Sales forecast', hint: 'History, next 3 months & assumptions' },
    ],
  },
  {
    heading: 'CSV extracts',
    items: [
      { type: 'summary', format: 'csv', label: 'Executive summary', hint: 'Key metrics as CSV' },
      { type: 'monthly', format: 'csv', label: 'Monthly trends', hint: 'Month-by-month performance' },
      { type: 'products', format: 'csv', label: 'Product performance', hint: 'Every product and its status' },
      { type: 'forecast', format: 'csv', label: 'Sales forecast', hint: 'Next-month projection' },
      { type: 'stock', format: 'csv', label: 'Stock recommendations', hint: 'Suggested units per product' },
      { type: 'insights', format: 'csv', label: 'Smart insights', hint: 'Automated business findings' },
    ],
  },
];

export default function ReportMenu({
  variant = 'btn-primary',
  size = '',
  label = 'Download report',
  align = 'right',
  compact = false,
}) {
  const { filters, activeFilterCount, pushToast, active } = useApp();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(null);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const handlePointer = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false);
    };
    const handleKey = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointer);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointer);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const handleDownload = async (option) => {
    const key = `${option.type}-${option.format}`;
    if (busy) return;
    setBusy(key);
    try {
      const filename = await downloadReport({ type: option.type, format: option.format }, filters);
      pushToast(`Report downloaded: ${filename}`, 'success');
      setOpen(false);
    } catch (error) {
      pushToast(error.message || 'Could not download the report.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const triggerClass = compact
    ? `icon-btn report-icon-btn ${open ? 'is-active' : ''}`
    : `btn ${variant} ${size} ${open ? 'is-open' : ''}`;

  return (
    <div className={`report-menu ${align === 'left' ? 'is-left' : ''}`} ref={rootRef}>
      {compact ? (
        <button
          type="button"
          className={triggerClass}
          onClick={() => setOpen((value) => !value)}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label="Download analytics report"
          title="Download analytics report"
          disabled={!active}
        >
          <Download size={18} />
        </button>
      ) : (
        <button
          type="button"
          className={triggerClass}
          onClick={() => setOpen((value) => !value)}
          aria-haspopup="menu"
          aria-expanded={open}
          disabled={!active}
        >
          <Download size={16} />
          <span>{label}</span>
          <ChevronDown size={15} className={open ? 'chevron-up' : ''} />
        </button>
      )}

      {open && (
        <div className="report-pop" role="menu" aria-label="Report downloads">
          <div className="report-pop-head">
            <span className="report-pop-icon">
              <Download size={16} />
            </span>
            <div>
              <strong>Download analytics report</strong>
              <small>
                {activeFilterCount > 0
                  ? 'Includes your active filters.'
                  : 'Uses the full active dataset.'}
              </small>
            </div>
          </div>

          <div className="report-pop-body">
            {REPORT_GROUPS.map((group) => (
              <div className="report-group" key={group.heading}>
                <p className="report-group-title">{group.heading}</p>
                {group.items.map((item) => {
                  const Icon = item.icon || (item.format === 'csv' ? FileText : item.featured ? FileSpreadsheet : Table2);
                  const key = `${item.type}-${item.format}`;
                  const isBusy = busy === key;
                  return (
                    <button
                      type="button"
                      role="menuitem"
                      key={key}
                      className={`report-option ${item.featured ? 'is-featured' : ''}`}
                      onClick={() => handleDownload(item)}
                      disabled={Boolean(busy)}
                    >
                      <span className="report-option-icon">
                        {isBusy ? <RefreshCw size={17} className="spin" /> : <Icon size={17} />}
                      </span>
                      <span className="report-option-text">
                        <strong>{item.label}</strong>
                        <small>{isBusy ? 'Preparing your file…' : item.hint}</small>
                      </span>
                      <span className={`report-format format-${item.format}`}>{item.format.toUpperCase()}</span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
