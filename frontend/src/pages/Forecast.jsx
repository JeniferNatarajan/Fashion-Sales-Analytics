import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CircleDollarSign,
  Download,
  FileSpreadsheet,
  FileText,
  Gauge,
  Info,
  Minus,
  Percent,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';
import ChartCanvas from '../components/ChartCanvas.jsx';
import FilterBar from '../components/FilterBar.jsx';
import { DeltaPill, EmptyBlock, ErrorBlock, LoadingBlock } from '../components/ui.jsx';
import { useApp } from '../context/AppContext.jsx';
import { useApiQuery } from '../hooks/useApiQuery.js';
import { downloadReport } from '../lib/api.js';
import { fmtCurrency, fmtDateTime, fmtNumber, fmtPercent, fmtSignedPercent } from '../lib/format.js';

const DIRECTION_META = {
  up: { label: 'Upward trend', tone: 'green', icon: ArrowUpRight },
  down: { label: 'Downward trend', tone: 'amber', icon: ArrowDownRight },
  flat: { label: 'Flat trend', tone: 'neutral', icon: Minus },
};

function buildForecastChart(data) {
  const { history, projection, metrics } = data;
  const nHist = history.length;
  const labels = [...history.map((row) => row.label), ...projection.map((row) => row.label)];
  const lastActual = history[nHist - 1].actual_revenue;

  const actual = [...history.map((row) => row.actual_revenue), ...projection.map(() => null)];
  const trend = [
    ...history.map((row) => row.trend_revenue),
    ...projection.map((_, index) =>
      Math.max(0, metrics.intercept + metrics.slope_per_month * (nHist + index)),
    ),
  ];
  const forecast = [
    ...history.map((_, index) => (index === nHist - 1 ? lastActual : null)),
    ...projection.map((row) => row.predicted_revenue),
  ];
  const low = [
    ...history.map((_, index) => (index === nHist - 1 ? lastActual : null)),
    ...projection.map((row) => row.confidence_low),
  ];
  const high = [
    ...history.map((_, index) => (index === nHist - 1 ? lastActual : null)),
    ...projection.map((row) => row.confidence_high),
  ];
  const actualPointRadius = [
    ...history.map((_, index) => (index === nHist - 1 ? 5 : 0)),
    ...projection.map(() => 0),
  ];

  return {
    data: {
      labels,
      datasets: [
        {
          label: 'Actual revenue',
          data: actual,
          borderColor: '#7c3aed',
          backgroundColor: 'rgba(124, 58, 237, 0.09)',
          fill: true,
          tension: 0.35,
          borderWidth: 2.8,
          pointRadius: actualPointRadius,
          pointBackgroundColor: '#7c3aed',
          pointBorderColor: '#ffffff',
          pointBorderWidth: 2,
          pointHoverRadius: 6,
          order: 3,
        },
        {
          label: 'Trend line',
          data: trend,
          borderColor: '#b9a5f7',
          borderDash: [4, 4],
          borderWidth: 2,
          fill: false,
          tension: 0,
          pointRadius: 0,
          pointHoverRadius: 0,
          order: 4,
        },
        {
          label: 'Forecast',
          data: forecast,
          borderColor: '#ec4899',
          backgroundColor: '#ec4899',
          borderDash: [7, 5],
          borderWidth: 2.8,
          fill: false,
          tension: 0.25,
          pointRadius: [...history.map(() => 0), ...projection.map(() => 4.5)],
          pointBackgroundColor: '#ec4899',
          pointBorderColor: '#ffffff',
          pointBorderWidth: 2,
          pointHoverRadius: 6,
          order: 2,
        },
      ],
    },
    options: {
      responsive: true,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        forecastBand: {
          low,
          high,
          fillColor: 'rgba(236, 72, 153, 0.13)',
        },
        tooltip: {
          callbacks: {
            label: (context) => {
              if (context.parsed.y === null || context.parsed.y === undefined) return null;
              const value = fmtCurrency(context.parsed.y, { cents: true });
              if (context.dataset.label === 'Forecast') {
                const row = projection[context.dataIndex - nHist];
                return [
                  ` Forecast: ${value}`,
                  row
                    ? ` 80% range: ${fmtCurrency(row.confidence_low)} – ${fmtCurrency(row.confidence_high)}`
                    : '',
                ].filter(Boolean);
              }
              return ` ${context.dataset.label}: ${value}`;
            },
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          border: { display: false },
          ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 9, font: { weight: '600' }, padding: 6 },
        },
        y: {
          beginAtZero: true,
          grace: '12%',
          grid: { color: '#efecf8' },
          border: { display: false },
          ticks: {
            callback: (value) => fmtCurrency(value, { compact: true }),
            maxTicksLimit: 5,
            padding: 8,
          },
        },
      },
    },
  };
}

export default function Forecast() {
  const { active, filters, resetFilters, activeFilterCount, pushToast } = useApp();
  const [downloading, setDownloading] = useState(null);

  const queryParams = {
    start_date: filters.start_date,
    end_date: filters.end_date,
    product: filters.product,
    category: filters.category,
  };
  const { data, loading, error, reload } = useApiQuery('/forecast', queryParams, {
    enabled: Boolean(active),
  });

  const chart = useMemo(() => (data?.can_forecast ? buildForecastChart(data) : null), [data]);

  const handleDownload = async (format) => {
    if (downloading) return;
    setDownloading(format);
    try {
      const filename = await downloadReport({ type: 'forecast', format }, filters);
      pushToast(`Forecast report downloaded: ${filename}`, 'success');
    } catch (err) {
      pushToast(err.message || 'Could not download the forecast report.', 'error');
    } finally {
      setDownloading(null);
    }
  };

  const header = (
    <div className="page-head">
      <div>
        <p className="eyebrow">
          <Sparkles size={14} /> Planning
        </p>
        <h1 className="page-title">Sales Forecast</h1>
        <p className="page-sub">
          A simple, transparent next-month revenue projection built from your historical sales trend.
        </p>
      </div>
      <div className="page-actions">
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => handleDownload('csv')}
          disabled={!data?.can_forecast || Boolean(downloading)}
        >
          {downloading === 'csv' ? <RefreshCw size={16} className="spin" /> : <FileText size={16} />}
          Forecast CSV
        </button>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => handleDownload('xlsx')}
          disabled={!data?.can_forecast || Boolean(downloading)}
        >
          {downloading === 'xlsx' ? <RefreshCw size={16} className="spin" /> : <FileSpreadsheet size={16} />}
          Forecast Excel
        </button>
      </div>
    </div>
  );

  if (!active) {
    return (
      <div className="page-stack">
        {header}
        <div className="card">
          <EmptyBlock
            icon={TrendingUp}
            title="No dataset is active yet"
            message="Upload a sales file or load the demo dataset to generate a forecast."
            action={
              <Link to="/upload" className="btn btn-primary">
                Upload sales data <ArrowRight size={15} />
              </Link>
            }
          />
        </div>
      </div>
    );
  }

  return (
    <div className="page-stack">
      {header}
      <FilterBar />

      {loading && data && (
        <div className="refresh-banner" role="status">
          <RefreshCw size={14} className="spin" /> Rebuilding the forecast for your filters…
        </div>
      )}

      {error && data && (
        <div className="inline-error" role="alert">
          <AlertCircle size={16} />
          <span>{error.message || 'Could not refresh the forecast.'}</span>
          <button type="button" className="inline-error-btn" onClick={reload}>
            <RefreshCw size={13} /> Retry
          </button>
        </div>
      )}

      {!data && loading && (
        <div className="card">
          <LoadingBlock label="Fitting the trend to your sales history…" rows={4} />
        </div>
      )}

      {!data && error && !loading && (
        <div className="card">
          <ErrorBlock message={error.message || 'Could not load the forecast.'} onRetry={reload} />
        </div>
      )}

      {data && !data.can_forecast && !loading && (
        <div className="card">
          <EmptyBlock
            icon={TrendingUp}
            title={data.has_data ? 'Not enough history to forecast yet' : 'No sales match these filters'}
            message={
              data.message ||
              'At least two months of sales history are needed to project the next month.'
            }
            action={
              activeFilterCount > 0 ? (
                <button type="button" className="btn btn-primary" onClick={resetFilters}>
                  <RefreshCw size={15} /> Clear all filters
                </button>
              ) : (
                <Link to="/upload" className="btn btn-primary">
                  Upload more sales data <ArrowRight size={15} />
                </Link>
              )
            }
          />
        </div>
      )}

      {data && data.can_forecast && chart && (
        <div className={`dash-body ${loading ? 'is-refreshing' : ''}`}>
          {(() => {
            const next = data.next_month;
            const metrics = data.metrics;
            const history = data.history;
            const lastHistory = history[history.length - 1];
            const direction = DIRECTION_META[data.direction] || DIRECTION_META.flat;
            const DirectionIcon = direction.icon;

            return (
              <>
                <section className="forecast-hero card" aria-label="Next month forecast">
                  <div className="forecast-hero-main">
                    <p className="eyebrow">
                      <Sparkles size={14} /> Next month forecast
                    </p>
                    <div className="forecast-month-row">
                      <h2>{next.label}</h2>
                      <span className={`badge badge-${direction.tone}`}>
                        <DirectionIcon size={13} /> {direction.label}
                      </span>
                    </div>
                    <div className="forecast-big">{fmtCurrency(next.predicted_revenue)}</div>
                    <p className="forecast-caption">Predicted revenue</p>
                    <div className="forecast-compare">
                      <DeltaPill
                        value={data.comparison_pct}
                        label={`vs ${lastHistory.label} actual`}
                      />
                      <span>
                        vs {lastHistory.label} actual of{' '}
                        <strong>{fmtCurrency(lastHistory.actual_revenue)}</strong>
                      </span>
                    </div>
                    <div className="forecast-range">
                      <span className="forecast-range-icon">
                        <Target size={17} />
                      </span>
                      <div>
                        <strong>
                          {fmtCurrency(next.confidence_low)} – {fmtCurrency(next.confidence_high)}
                        </strong>
                        <small>80% confidence range for {next.label}</small>
                      </div>
                    </div>
                  </div>

                  <div className="forecast-tiles">
                    <div className="forecast-tile">
                      <span className="forecast-tile-label">
                        <CircleDollarSign size={15} /> Predicted profit
                      </span>
                      <strong>{fmtCurrency(next.predicted_profit)}</strong>
                      <small>at {fmtPercent(metrics.avg_profit_margin_pct)} average margin</small>
                    </div>
                    <div className="forecast-tile">
                      <span className="forecast-tile-label">
                        <ShoppingBag size={15} /> Predicted orders
                      </span>
                      <strong>{fmtNumber(next.predicted_orders)}</strong>
                      <small>{fmtCurrency(metrics.avg_order_value, { cents: true })} avg. order value</small>
                    </div>
                    <div className="forecast-tile">
                      <span className="forecast-tile-label">
                        <Gauge size={15} /> Predicted units
                      </span>
                      <strong>{fmtNumber(next.predicted_units)}</strong>
                      <small>{fmtCurrency(metrics.avg_unit_price, { cents: true })} avg. selling price</small>
                    </div>
                  </div>
                </section>

                <section aria-label="Forecast chart">
                  <article className="card chart-card">
                    <div className="card-head">
                      <div>
                        <h2 className="card-title">Revenue history &amp; 3-month forecast</h2>
                        <p className="card-sub">
                          {metrics.months_used} months of history fitted with a linear trend · R²{' '}
                          {metrics.r_squared.toFixed(3)}
                        </p>
                      </div>
                      <div className="chart-legend chart-legend-wrap" aria-hidden="true">
                        <span>
                          <i className="legend-dot dot-violet" /> Actual revenue
                        </span>
                        <span>
                          <i className="legend-dash" /> Trend line
                        </span>
                        <span>
                          <i className="legend-dot dot-pink" /> Forecast
                        </span>
                        <span>
                          <i className="legend-band" /> 80% confidence
                        </span>
                      </div>
                    </div>
                    <ChartCanvas
                      type="line"
                      data={chart.data}
                      options={chart.options}
                      height={360}
                      ariaLabel="Line chart of actual monthly revenue and a three-month revenue forecast with a confidence band"
                    />
                  </article>
                </section>

                <section className="forecast-grid" aria-label="Forecast detail and model metrics">
                  <article className="card">
                    <div className="card-head">
                      <div>
                        <h2 className="card-title">Monthly projection</h2>
                        <p className="card-sub">Expected revenue, profit and volume for the next three months</p>
                      </div>
                      <span className="badge badge-violet">{next.label} is next</span>
                    </div>
                    <div className="table-scroll">
                      <table className="data-table projection-table">
                        <thead>
                          <tr>
                            <th>Month</th>
                            <th className="num">
                              Predicted
                              <br />
                              revenue
                            </th>
                            <th className="num">
                              80% confidence
                              <br />
                              range
                            </th>
                            <th className="num">
                              Predicted
                              <br />
                              profit
                            </th>
                            <th className="num">Orders</th>
                            <th className="num">Units</th>
                          </tr>
                        </thead>
                        <tbody>
                          {data.projection.map((row, index) => (
                            <tr key={row.month} className={index === 0 ? 'row-highlight' : ''}>
                              <td>
                                <div className="projection-month">
                                  <strong>{row.label}</strong>
                                </div>
                              </td>
                              <td className="num">
                                <strong>{fmtCurrency(row.predicted_revenue, { cents: true })}</strong>
                              </td>
                              <td className="num projection-range">
                                {fmtCurrency(row.confidence_low)} – {fmtCurrency(row.confidence_high)}
                              </td>
                              <td className="num">{fmtCurrency(row.predicted_profit, { cents: true })}</td>
                              <td className="num">{fmtNumber(row.predicted_orders)}</td>
                              <td className="num">{fmtNumber(row.predicted_units)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <p className="table-hint">
                      <Info size={14} /> Profit, orders and units are derived from the average margin, order value and
                      selling price of the selected period.
                    </p>
                  </article>

                  <article className="card model-card">
                    <div className="card-head">
                      <div>
                        <h2 className="card-title">Model details</h2>
                        <p className="card-sub">How this forecast was calculated</p>
                      </div>
                      <span className="badge badge-teal">Linear trend</span>
                    </div>
                    <dl className="model-list">
                      <div>
                        <dt>Months analysed</dt>
                        <dd>{fmtNumber(metrics.months_used)}</dd>
                      </div>
                      <div>
                        <dt>Trend slope per month</dt>
                        <dd>
                          {metrics.slope_per_month >= 0 ? '+' : '−'}
                          {fmtCurrency(Math.abs(metrics.slope_per_month), { cents: true })}
                        </dd>
                      </div>
                      <div>
                        <dt>Model fit (R²)</dt>
                        <dd>{metrics.r_squared.toFixed(3)}</dd>
                      </div>
                      <div>
                        <dt>Residual std. deviation</dt>
                        <dd>{fmtCurrency(metrics.residual_std, { cents: true })}</dd>
                      </div>
                      <div>
                        <dt>Avg. monthly growth</dt>
                        <dd>
                          {metrics.avg_monthly_growth_pct === null || metrics.avg_monthly_growth_pct === undefined
                            ? '—'
                            : fmtSignedPercent(metrics.avg_monthly_growth_pct)}
                        </dd>
                      </div>
                      <div>
                        <dt>Avg. profit margin</dt>
                        <dd>{fmtPercent(metrics.avg_profit_margin_pct)}</dd>
                      </div>
                      <div>
                        <dt>Avg. order value</dt>
                        <dd>{fmtCurrency(metrics.avg_order_value, { cents: true })}</dd>
                      </div>
                      <div>
                        <dt>Avg. selling price / unit</dt>
                        <dd>{fmtCurrency(metrics.avg_unit_price, { cents: true })}</dd>
                      </div>
                    </dl>
                    <p className="model-note">
                      <Percent size={14} />
                      <span>
                        R² of {metrics.r_squared.toFixed(3)} means about{' '}
                        <strong>{Math.round(metrics.r_squared * 100)}%</strong> of month-to-month revenue variation is
                        explained by the trend — the rest comes from seasonality, promotions and random demand.
                      </span>
                    </p>
                    <p className="model-stamp">
                      Generated {fmtDateTime(data.generated_at)} · {data.dataset?.name || active.name}
                    </p>
                  </article>
                </section>

                <section aria-label="Forecast assumptions">
                  <article className="card assumptions-card">
                    <div className="card-head">
                      <div>
                        <h2 className="card-title">How to read this forecast</h2>
                        <p className="card-sub">Assumptions and limitations of the model</p>
                      </div>
                    </div>
                    <ol className="assumption-list">
                      {data.assumptions.map((assumption, index) => (
                        <li key={index}>
                          <span className="assumption-no">{index + 1}</span>
                          <p>{assumption}</p>
                        </li>
                      ))}
                    </ol>
                    <div className="assumptions-actions">
                      <Link to="/dashboard" className="btn btn-soft btn-sm">
                        <TrendingUp size={15} /> Back to dashboard
                      </Link>
                      <Link to="/upload" className="btn btn-ghost btn-sm">
                        <Download size={15} /> Add more sales data
                      </Link>
                    </div>
                  </article>
                </section>
              </>
            );
          })()}
        </div>
      )}
    </div>
  );
}
