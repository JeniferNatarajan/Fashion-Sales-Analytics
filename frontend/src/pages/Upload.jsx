import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  FileUp,
  Info,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  TriangleAlert,
  UploadCloud,
  X,
} from 'lucide-react';
import { EmptyBlock, ErrorBlock, LoadingBlock, StatusBadge } from '../components/ui.jsx';
import { useApp } from '../context/AppContext.jsx';
import { apiDelete, apiGet, apiPost, downloadSample } from '../lib/api.js';
import { fmtDate, fmtDateTime, fmtFileSize, fmtNumber } from '../lib/format.js';

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXTENSIONS = ['.csv', '.xlsx', '.xls'];

const REQUIRED_COLUMNS = [
  { name: 'Date', hint: 'Sale date, e.g. 2026-04-18' },
  { name: 'Product Name', hint: 'Style or product title' },
  { name: 'Category', hint: 'e.g. Tops, Dresses, Footwear' },
  { name: 'Quantity', hint: 'Whole number above 0' },
  { name: 'Selling Price', hint: 'Price per unit sold' },
  { name: 'Cost Price', hint: 'Cost per unit to you' },
  { name: 'Order ID', hint: 'Groups rows into one order' },
];

const REPORT_LABELS = {
  full: 'Full analytics workbook',
  summary: 'Executive summary',
  monthly: 'Monthly trends',
  products: 'Product performance',
  forecast: 'Sales forecast',
  stock: 'Stock recommendations',
  insights: 'Smart insights',
};

const TIPS = [
  'Keep the header row exactly as listed — column matching ignores capitalisation and extra spaces.',
  'Quantity must be a whole number above 0; Selling Price and Cost Price must be 0 or more.',
  'Dates should be valid calendar dates between 2000 and 2100 (Excel date cells are converted automatically).',
  'Files can hold up to 50,000 rows and 10 MB. Extra columns are ignored, and identical rows are kept as separate sales lines.',
  'A bad file never replaces your current data — validation happens before anything is saved.',
];

function validateFile(file) {
  if (!file) return 'Please choose a CSV or Excel file.';
  const extension = file.name.includes('.') ? `.${file.name.split('.').pop().toLowerCase()}` : '';
  if (!ALLOWED_EXTENSIONS.includes(extension)) {
    return `Unsupported file type${extension ? ` (${extension})` : ''}. Please upload a .csv, .xlsx or .xls file.`;
  }
  if (file.size === 0) return 'That file is empty. Choose a file that contains sales rows.';
  if (file.size > MAX_FILE_BYTES) return 'That file is larger than the 10 MB limit. Split it into smaller files and try again.';
  return null;
}

function filtersLabel(filters) {
  const entries = Object.entries(filters || {}).filter(([, value]) => value);
  if (!entries.length) return 'No filters';
  return entries.map(([key, value]) => `${key.replace('_', ' ')}: ${value}`).join(' · ');
}

export default function Upload() {
  const { datasets, active, loadingDatasets, datasetsError, applyDatasetPayload, refreshDatasets, pushToast } = useApp();

  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState(null);
  const [uploadResult, setUploadResult] = useState(null);
  const [sampleBusy, setSampleBusy] = useState(null);
  const [rowBusy, setRowBusy] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState(null);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const payload = await apiGet('/reports/history', { limit: 6 });
      setHistory(payload.history || []);
      setHistoryError(null);
    } catch (error) {
      setHistoryError(error.message || 'Could not load report history.');
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    if (!confirmDelete) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !deleting) setConfirmDelete(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmDelete, deleting]);

  const chooseFile = (candidate) => {
    setUploadResult(null);
    if (!candidate) return;
    const problem = validateFile(candidate);
    if (problem) {
      setFile(null);
      setUploadError({ message: problem, details: [] });
      return;
    }
    setUploadError(null);
    setFile(candidate);
  };

  const onDrop = (event) => {
    event.preventDefault();
    setDragging(false);
    if (uploading) return;
    const dropped = event.dataTransfer?.files?.[0];
    if (dropped) chooseFile(dropped);
  };

  const clearFile = () => {
    setFile(null);
    setUploadError(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  const handleUpload = async () => {
    if (!file || uploading) return;
    setUploading(true);
    setUploadError(null);
    setUploadResult(null);
    const form = new FormData();
    form.append('file', file);
    try {
      const payload = await apiPost('/upload', form);
      applyDatasetPayload(payload);
      setUploadResult({
        message: payload.message,
        warnings: payload.warnings || [],
        dataset: payload.dataset,
      });
      setFile(null);
      if (inputRef.current) inputRef.current.value = '';
      pushToast('Dataset uploaded — dashboard, products and forecast are now in sync.', 'success');
      loadHistory();
    } catch (error) {
      setUploadError({
        message: error.message || 'The upload failed. Please try again.',
        details: error.details || [],
      });
      pushToast(error.message || 'Upload failed.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleSample = async (format) => {
    if (sampleBusy) return;
    setSampleBusy(format);
    try {
      const filename = await downloadSample(format);
      pushToast(`Sample dataset downloaded: ${filename}`, 'success');
    } catch (error) {
      pushToast(error.message || 'Could not download the sample dataset.', 'error');
    } finally {
      setSampleBusy(null);
    }
  };

  const handleActivate = async (dataset) => {
    if (rowBusy) return;
    setRowBusy(`activate-${dataset.id}`);
    try {
      const payload = await apiPost(`/datasets/${dataset.id}/activate`, {});
      applyDatasetPayload(payload);
      pushToast(payload.message || `“${dataset.name}” is now active.`, 'success');
    } catch (error) {
      pushToast(error.message || 'Could not activate that dataset.', 'error');
    } finally {
      setRowBusy(null);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete || deleting) return;
    setDeleting(true);
    setRowBusy(`delete-${confirmDelete.id}`);
    try {
      const payload = await apiDelete(`/datasets/${confirmDelete.id}`);
      applyDatasetPayload(payload);
      pushToast(payload.message || 'Dataset deleted.', 'success');
      setConfirmDelete(null);
    } catch (error) {
      pushToast(error.message || 'Could not delete that dataset.', 'error');
      setConfirmDelete(null);
    } finally {
      setDeleting(false);
      setRowBusy(null);
    }
  };

  const fileExtension = file ? `.${file.name.split('.').pop().toLowerCase()}` : '';
  const FileIcon = fileExtension === '.csv' ? FileText : FileSpreadsheet;

  return (
    <div className="page-stack">
      <div className="page-head">
        <div>
          <p className="eyebrow">
            <Database size={14} /> Data management
          </p>
          <h1 className="page-title">Upload Data</h1>
          <p className="page-sub">
            Bring in your fashion sales in CSV or Excel format. Every metric, chart, insight and forecast is
            recalculated automatically.
          </p>
        </div>
        {active && (
          <div className="page-actions">
            <span className="active-dataset-pill">
              <span className="dataset-chip-dot" /> Active: <strong>{active.name}</strong>
            </span>
          </div>
        )}
      </div>

      <div className="upload-grid">
        <section className="card upload-card" aria-label="Upload sales data">
          <div className="card-head">
            <div>
              <h2 className="card-title">Upload a sales file</h2>
              <p className="card-sub">CSV, XLSX or XLS · up to 10 MB · up to 50,000 rows</p>
            </div>
          </div>

          <div
            className={`dropzone ${dragging ? 'is-dragging' : ''} ${file ? 'has-file' : ''} ${uploading ? 'is-busy' : ''}`}
            onDragOver={(event) => {
              event.preventDefault();
              if (!uploading) setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            onClick={() => !uploading && inputRef.current?.click()}
            onKeyDown={(event) => {
              if ((event.key === 'Enter' || event.key === ' ') && event.target === event.currentTarget && !uploading) {
                event.preventDefault();
                inputRef.current?.click();
              }
            }}
            role="button"
            tabIndex={0}
            aria-label="Choose or drop a CSV or Excel sales file"
          >
            <input
              ref={inputRef}
              id="sales-file"
              type="file"
              accept=".csv,.xlsx,.xls,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              onChange={(event) => chooseFile(event.target.files?.[0])}
              disabled={uploading}
            />

            {file ? (
              <div className="picked-file">
                <span className="picked-file-icon">
                  <FileIcon size={26} />
                </span>
                <div className="picked-file-text">
                  <strong>{file.name}</strong>
                  <small>
                    {fmtFileSize(file.size)} · {fileExtension.replace('.', '').toUpperCase()} file · ready to upload
                  </small>
                </div>
                <button
                  type="button"
                  className="icon-btn picked-file-remove"
                  onClick={(event) => {
                    event.stopPropagation();
                    clearFile();
                  }}
                  aria-label="Remove selected file"
                  disabled={uploading}
                >
                  <X size={17} />
                </button>
              </div>
            ) : (
              <div className="dropzone-empty">
                <span className="dropzone-icon">
                  <UploadCloud size={28} />
                </span>
                <strong>Drag &amp; drop your sales file here</strong>
                <p>or</p>
                <button
                  type="button"
                  className="btn btn-soft btn-sm"
                  onClick={(event) => {
                    event.stopPropagation();
                    inputRef.current?.click();
                  }}
                  disabled={uploading}
                >
                  <FileUp size={15} /> Browse files
                </button>
                <small>CSV, XLSX or XLS — maximum 10 MB</small>
              </div>
            )}
          </div>

          {file && (
            <div className="upload-actions">
              <button type="button" className="btn btn-primary" onClick={handleUpload} disabled={uploading}>
                {uploading ? <RefreshCw size={16} className="spin" /> : <Sparkles size={16} />}
                {uploading ? 'Validating & saving rows…' : 'Upload & analyze'}
              </button>
              <button type="button" className="btn btn-ghost" onClick={clearFile} disabled={uploading}>
                Cancel
              </button>
              <span className="upload-actions-note">Your current dataset stays active until the upload succeeds.</span>
            </div>
          )}

          {uploadError && (
            <div className="alert alert-error" role="alert">
              <span className="alert-icon">
                <AlertCircle size={18} />
              </span>
              <div>
                <strong>{uploadError.message}</strong>
                {uploadError.details?.length > 0 && (
                  <ul className="alert-list">
                    {uploadError.details.map((detail, index) => (
                      <li key={index}>{detail}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {uploadResult && (
            <div className="alert alert-success" role="status">
              <span className="alert-icon">
                <CheckCircle2 size={18} />
              </span>
              <div>
                <strong>{uploadResult.message}</strong>
                <p>
                  {fmtNumber(uploadResult.dataset.row_count)} rows · {fmtDate(uploadResult.dataset.date_min)} –{' '}
                  {fmtDate(uploadResult.dataset.date_max)}
                </p>
                {uploadResult.warnings?.length > 0 && (
                  <ul className="alert-list alert-list-warn">
                    {uploadResult.warnings.map((warning, index) => (
                      <li key={index}>
                        <TriangleAlert size={13} /> {warning}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          <div className="required-block">
            <p className="required-title">
              <Info size={14} /> Required columns in your file
            </p>
            <ul className="column-list">
              {REQUIRED_COLUMNS.map((column) => (
                <li key={column.name}>
                  <code>{column.name}</code>
                  <span>{column.hint}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="card sample-card" aria-label="Sample dataset">
          <div className="card-head">
            <div>
              <h2 className="card-title">Download a sample dataset</h2>
              <p className="card-sub">
                A realistic 12-month fashion sales file with 14 products, seasonality, growth and two loss-making
                styles — perfect for testing the upload flow.
              </p>
            </div>
          </div>

          <div className="sample-visual" aria-hidden="true">
            <span className="sample-chip chip-1">Tops</span>
            <span className="sample-chip chip-2">Dresses</span>
            <span className="sample-chip chip-3">Outerwear</span>
            <span className="sample-chip chip-4">Footwear</span>
            <span className="sample-chip chip-5">Accessories</span>
            <span className="sample-chip chip-6">Bottoms</span>
            <div className="sample-visual-text">
              <strong>2026 demo year</strong>
              <small>6 categories · 14 products · multi-item orders</small>
            </div>
          </div>

          <div className="sample-actions">
            <button
              type="button"
              className="btn btn-primary sample-btn"
              onClick={() => handleSample('csv')}
              disabled={Boolean(sampleBusy)}
            >
              {sampleBusy === 'csv' ? <RefreshCw size={16} className="spin" /> : <Download size={16} />}
              <span>
                <strong>Sample CSV</strong>
                <small>fashionpulse_sample_sales.csv</small>
              </span>
            </button>
            <button
              type="button"
              className="btn btn-ghost sample-btn"
              onClick={() => handleSample('xlsx')}
              disabled={Boolean(sampleBusy)}
            >
              {sampleBusy === 'xlsx' ? <RefreshCw size={16} className="spin" /> : <FileSpreadsheet size={16} />}
              <span>
                <strong>Sample Excel</strong>
                <small>fashionpulse_sample_sales.xlsx</small>
              </span>
            </button>
          </div>

          <div className="sample-note">
            <ShieldCheck size={16} />
            <p>
              The same data powers the built-in demo dataset already loaded on first run, so your sample analytics
              match the dashboard examples.
            </p>
          </div>
        </section>
      </div>

      <section className="card" aria-label="Your datasets">
        <div className="card-head">
          <div>
            <h2 className="card-title">Your datasets</h2>
            <p className="card-sub">
              Activate any dataset to switch every chart, table, insight and report. Deleting is permanent.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => refreshDatasets({ silent: true })}
            disabled={loadingDatasets}
          >
            <RefreshCw size={14} className={loadingDatasets ? 'spin' : ''} /> Refresh
          </button>
        </div>

        {datasetsError && datasets.length === 0 && (
          <ErrorBlock message={datasetsError} onRetry={() => refreshDatasets()} />
        )}

        {!datasetsError && loadingDatasets && datasets.length === 0 && (
          <LoadingBlock label="Loading your datasets…" rows={2} />
        )}

        {!loadingDatasets && !datasetsError && datasets.length === 0 && (
          <EmptyBlock
            icon={Database}
            title="No datasets yet"
            message="Upload your first CSV or Excel file above to get started."
          />
        )}

        {datasets.length > 0 && (
          <div className="table-scroll">
            <table className="data-table dataset-table">
              <thead>
                <tr>
                  <th>Dataset</th>
                  <th className="num">Rows</th>
                  <th>Date range</th>
                  <th>Uploaded</th>
                  <th>Status</th>
                  <th className="actions-col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {datasets.map((dataset) => {
                  const isActive = Boolean(dataset.is_active);
                  return (
                    <tr key={dataset.id} className={isActive ? 'row-highlight' : ''}>
                      <td>
                        <div className="cell-product">
                          <strong>
                            {dataset.name}{' '}
                            {dataset.is_demo && <span className="badge badge-violet">Demo</span>}
                          </strong>
                          <small>
                            <FileText size={12} /> {dataset.source_filename || 'uploaded file'}
                          </small>
                        </div>
                      </td>
                      <td className="num" data-label="Rows">
                        {fmtNumber(dataset.row_count)}
                      </td>
                      <td data-label="Date range">
                        {fmtDate(dataset.date_min)} – {fmtDate(dataset.date_max)}
                      </td>
                      <td data-label="Uploaded">{fmtDateTime(dataset.uploaded_at)}</td>
                      <td data-label="Status">
                        {isActive ? (
                          <span className="badge badge-green">
                            <Check size={12} /> Active
                          </span>
                        ) : (
                          <span className="badge badge-neutral">Inactive</span>
                        )}
                      </td>
                      <td className="actions-col" data-label="Actions">
                        <div className="row-actions">
                          {!isActive && (
                            <button
                              type="button"
                              className="btn btn-soft btn-sm"
                              onClick={() => handleActivate(dataset)}
                              disabled={Boolean(rowBusy)}
                            >
                              {rowBusy === `activate-${dataset.id}` ? (
                                <RefreshCw size={14} className="spin" />
                              ) : (
                                <Check size={14} />
                              )}
                              Use dataset
                            </button>
                          )}
                          <button
                            type="button"
                            className="icon-btn icon-btn-danger"
                            onClick={() => setConfirmDelete(dataset)}
                            disabled={datasets.length <= 1 || Boolean(rowBusy)}
                            aria-label={`Delete ${dataset.name}`}
                            title={
                              datasets.length <= 1
                                ? 'Keep at least one dataset so the dashboard always has data'
                                : `Delete ${dataset.name}`
                            }
                          >
                            {rowBusy === `delete-${dataset.id}` ? (
                              <RefreshCw size={16} className="spin" />
                            ) : (
                              <Trash2 size={16} />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="upload-bottom">
        <section className="card" aria-label="Report history">
          <div className="card-head">
            <div>
              <h2 className="card-title">
                <span className="title-with-icon">
                  <span className="title-icon">
                    <Clock size={16} />
                  </span>
                  Recent report downloads
                </span>
              </h2>
              <p className="card-sub">Every analytics report generated from this app is logged in SQLite.</p>
            </div>
            <button type="button" className="icon-btn" onClick={loadHistory} aria-label="Refresh report history" title="Refresh report history">
              <RefreshCw size={16} className={historyLoading ? 'spin' : ''} />
            </button>
          </div>

          {historyError && <p className="inline-note inline-note-error">{historyError}</p>}

          {!historyError && historyLoading && history.length === 0 && (
            <LoadingBlock label="Loading report history…" rows={2} />
          )}

          {!historyError && !historyLoading && history.length === 0 && (
            <div className="history-empty">
              <FileSpreadsheet size={22} />
              <strong>No reports generated yet</strong>
              <p>
                Use <em>Download report</em> on the Dashboard, or the forecast buttons on the Sales Forecast page, and
                your exports will appear here.
              </p>
            </div>
          )}

          {history.length > 0 && (
            <ul className="history-list">
              {history.map((item) => (
                <li key={item.id}>
                  <span className="history-icon">
                    {item.format === 'csv' ? <FileText size={17} /> : <FileSpreadsheet size={17} />}
                  </span>
                  <div className="history-text">
                    <strong>{REPORT_LABELS[item.report_type] || item.report_type}</strong>
                    <small>
                      {filtersLabel(item.filters)} · {fmtNumber(item.row_count)} rows · {fmtDateTime(item.created_at)}
                    </small>
                  </div>
                  <span className={`report-format format-${item.format}`}>{item.format.toUpperCase()}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card tips-card" aria-label="Data quality tips">
          <div className="card-head">
            <div>
              <h2 className="card-title">
                <span className="title-with-icon">
                  <span className="title-icon">
                    <ShieldCheck size={16} />
                  </span>
                  Data quality rules
                </span>
              </h2>
              <p className="card-sub">What the validator checks before saving your rows</p>
            </div>
          </div>
          <ul className="tips-list">
            {TIPS.map((tip, index) => (
              <li key={index}>
                <span className="tip-no">{index + 1}</span>
                <p>{tip}</p>
              </li>
            ))}
          </ul>
          <div className="tips-status">
            <StatusBadge status="Healthy" />
            <span>Rows with problems are rejected with exact row numbers so you can fix them quickly.</span>
          </div>
        </section>
      </div>

      {confirmDelete && (
        <div
          className="modal-backdrop"
          role="presentation"
          onClick={() => !deleting && setConfirmDelete(null)}
        >
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-dataset-title"
            onClick={(event) => event.stopPropagation()}
          >
            <span className="modal-icon">
              <Trash2 size={20} />
            </span>
            <h2 id="delete-dataset-title">Delete “{confirmDelete.name}”?</h2>
            <p>
              This permanently removes {fmtNumber(confirmDelete.row_count)} sales rows from the SQLite database.
              {confirmDelete.is_active
                ? ' Another dataset will become active automatically so the dashboard keeps working.'
                : ' The active dataset will not change.'}
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setConfirmDelete(null)}
                disabled={deleting}
              >
                Cancel
              </button>
              <button type="button" className="btn btn-danger" onClick={handleDelete} disabled={deleting}>
                {deleting ? <RefreshCw size={15} className="spin" /> : <Trash2 size={15} />}
                {deleting ? 'Deleting…' : 'Delete dataset'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
