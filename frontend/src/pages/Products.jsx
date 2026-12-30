import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  CircleDollarSign,
  Package,
  RefreshCw,
  Search,
  Shirt,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
  X,
} from 'lucide-react';
import ChartCanvas from '../components/ChartCanvas.jsx';
import FilterBar from '../components/FilterBar.jsx';
import { EmptyBlock, ErrorBlock, LoadingBlock, StatusBadge } from '../components/ui.jsx';
import { useApp } from '../context/AppContext.jsx';
import { useApiQuery } from '../hooks/useApiQuery.js';
import { fmtCurrency, fmtNumber, fmtPercent } from '../lib/format.js';

const VALID_SORTS = [
  'product_name',
  'category',
  'units_sold',
  'orders',
  'revenue',
  'cost',
  'profit',
  'margin_pct',
  'share_pct',
  'avg_selling_price',
];

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'healthy', label: 'Healthy (margin 25%+)' },
  { value: 'low', label: 'Low margin (under 25%)' },
  { value: 'loss', label: 'Loss-making' },
];

const TEXT_SORTS = new Set(['product_name', 'category']);

function pageNumbers(current, total) {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);
  const pages = new Set([1, total, current, current - 1, current + 1]);
  const sorted = [...pages].filter((page) => page >= 1 && page <= total).sort((a, b) => a - b);
  const result = [];
  sorted.forEach((page, index) => {
    if (index > 0 && page - sorted[index - 1] > 1) result.push(`gap-${page}`);
    result.push(page);
  });
  return result;
}

/** Splits a product name into at most two lines so narrow charts never clip labels. */
function wrapAxisLabel(label, maxChars) {
  if (label.length <= maxChars) return label;
  const words = label.split(' ');
  const lines = [];
  let current = '';
  words.forEach((word) => {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  });
  if (current) lines.push(current);
  if (lines.length <= 2) return lines;
  return [lines[0], `${lines.slice(1).join(' ').slice(0, maxChars - 1)}…`];
}

function SortIndicator({ column, activeSort, order }) {
  if (activeSort !== column) return <ChevronsUpDown size={14} className="sort-idle" />;
  return order === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />;
}

export default function Products() {
  const {
    active,
    filters,
    loadingDatasets,
    resetFilters,
    filterOptions,
    activeFilterCount,
  } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawSort = searchParams.get('sort') || 'revenue';
  const sort = VALID_SORTS.includes(rawSort) ? rawSort : 'revenue';
  const order = searchParams.get('order') === 'asc' ? 'asc' : 'desc';
  const status = ['loss', 'low', 'healthy'].includes(searchParams.get('status'))
    ? searchParams.get('status')
    : '';

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(8);

  const updateParams = (updates) => {
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        Object.entries(updates).forEach(([key, value]) => {
          if (value) next.set(key, value);
          else next.delete(key);
        });
        return next;
      },
      { replace: true },
    );
  };

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchInput.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    setPage(1);
  }, [search, status, sort, order, perPage, filters.start_date, filters.end_date, filters.product, filters.category]);

  useEffect(() => {
    setPage(1);
  }, [active?.id]);

  const baseFilters = {
    start_date: filters.start_date,
    end_date: filters.end_date,
    product: filters.product,
    category: filters.category,
  };

  const listParams = {
    ...baseFilters,
    search,
    sort,
    order,
    page,
    per_page: perPage,
    status,
  };
  const chartParams = { ...baseFilters, sort: 'revenue', order: 'desc', page: 1, per_page: 50 };

  const listQuery = useApiQuery('/products', listParams, { enabled: Boolean(active) });
  const chartQuery = useApiQuery('/products', chartParams, { enabled: Boolean(active) });

  const data = listQuery.data;
  const loading = listQuery.loading;
  const error = listQuery.error;

  const chart = useMemo(() => {
    const items = chartQuery.data?.items || [];
    if (!items.length) return null;
    const top = items.slice(0, 8);
    return {
      count: top.length,
      data: {
        labels: top.map((item) => item.product_name),
        datasets: [
          {
            label: 'Revenue',
            data: top.map((item) => item.revenue),
            backgroundColor: top.map((item) =>
              item.profit < 0
                ? 'rgba(244, 63, 94, 0.85)'
                : item.margin_pct < 25
                  ? 'rgba(245, 158, 11, 0.85)'
                  : 'rgba(124, 58, 237, 0.88)',
            ),
            hoverBackgroundColor: top.map((item) =>
              item.profit < 0 ? '#e11d48' : item.margin_pct < 25 ? '#d97706' : '#6d28d9',
            ),
            borderRadius: 8,
            borderSkipped: false,
            barThickness: 18,
          },
        ],
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          tooltip: {
            callbacks: {
              label: (context) => {
                const item = top[context.dataIndex];
                return [
                  ` Revenue: ${fmtCurrency(item.revenue, { cents: true })}`,
                  ` Profit: ${fmtCurrency(item.profit, { cents: true })} (${fmtPercent(item.margin_pct)} margin)`,
                  ` Units sold: ${fmtNumber(item.units_sold)}`,
                ];
              },
            },
          },
        },
        scales: {
          x: {
            beginAtZero: true,
            grace: '6%',
            grid: { color: '#efecf8' },
            border: { display: false },
            ticks: { callback: (value) => fmtCurrency(value, { compact: true }), maxTicksLimit: 5 },
          },
          y: {
            grid: { display: false },
            border: { display: false },
            ticks: {
              color: '#3d3563',
              font: { weight: '600', size: 11.5 },
              autoSkip: false,
              callback(value) {
                const label = this.getLabelForValue(value);
                // Narrow chart cards cap the axis width, so wrap names onto two lines there.
                if (typeof window !== 'undefined' && window.innerWidth <= 700) {
                  return wrapAxisLabel(label, 15);
                }
                return label.length > 24 ? `${label.slice(0, 23)}…` : label;
              },
            },
          },
        },
      },
    };
  }, [chartQuery.data]);

  const handleSort = (column) => {
    const nextOrder =
      sort === column ? (order === 'desc' ? 'asc' : 'desc') : TEXT_SORTS.has(column) ? 'asc' : 'desc';
    updateParams({ sort: column, order: nextOrder });
    setPage(1);
  };

  const clearSearchAndStatus = () => {
    setSearchInput('');
    setSearch('');
    updateParams({ status: '' });
    setPage(1);
  };

  const header = (
    <div className="page-head">
      <div>
        <p className="eyebrow">
          <Shirt size={14} /> Product intelligence
        </p>
        <h1 className="page-title">Product Analytics</h1>
        <p className="page-sub">
          Compare every style side by side — units, revenue, profit and margin — and spot winners and losers fast.
        </p>
      </div>
      <div className="page-actions">
        <Link to="/forecast" className="btn btn-soft">
          <TrendingUp size={16} /> Sales forecast
        </Link>
      </div>
    </div>
  );

  if (loadingDatasets && !active) {
    return (
      <div className="page-stack">
        {header}
        <div className="card">
          <LoadingBlock label="Loading product catalogue…" />
        </div>
      </div>
    );
  }

  if (!active) {
    return (
      <div className="page-stack">
        {header}
        <div className="card">
          <EmptyBlock
            icon={Package}
            title="No dataset is active yet"
            message="Upload a sales file or load the demo dataset to unlock product analytics."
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

  const summary = data?.summary;
  const noFilteredSales = data && summary && summary.total_products === 0;
  const noMatches = data && summary && summary.total_products > 0 && data.total === 0;
  const items = data?.items || [];
  const total = data?.total || 0;
  const pages = data?.pages || 1;
  const currentPage = data?.page || page;
  const startIndex = total === 0 ? 0 : (currentPage - 1) * (data?.per_page || perPage) + 1;
  const endIndex = Math.min(total, startIndex + (data?.per_page || perPage) - 1);
  const lossCount = summary?.loss_making_count || 0;
  const chartHeight = Math.max(250, (chart?.count || 6) * 46 + 36);

  const summaryCards = summary
    ? [
        {
          key: 'total',
          label: 'Products tracked',
          value: fmtNumber(summary.total_products),
          sub: `${fmtNumber(summary.total_units)} units sold in this view`,
          icon: Package,
          tone: 'violet',
        },
        {
          key: 'units',
          label: 'Best seller by units',
          value: summary.top_by_units?.product_name || '—',
          sub: summary.top_by_units
            ? `${fmtNumber(summary.top_by_units.units_sold)} units · ${fmtCurrency(summary.top_by_units.revenue)} revenue`
            : '',
          icon: TrendingUp,
          tone: 'teal',
          compact: true,
        },
        {
          key: 'revenue',
          label: 'Highest revenue product',
          value: summary.top_by_revenue?.product_name || '—',
          sub: summary.top_by_revenue
            ? `${fmtCurrency(summary.top_by_revenue.revenue)} revenue · ${fmtPercent(summary.top_by_revenue.margin_pct)} margin`
            : '',
          icon: CircleDollarSign,
          tone: 'pink',
          compact: true,
        },
        {
          key: 'slow',
          label: 'Slowest mover',
          value: summary.least_by_units?.product_name || '—',
          sub: summary.least_by_units
            ? `Only ${fmtNumber(summary.least_by_units.units_sold)} units · ${fmtCurrency(summary.least_by_units.revenue)} revenue`
            : '',
          icon: TrendingDown,
          tone: 'amber',
          compact: true,
        },
      ]
    : [];

  return (
    <div className="page-stack">
      {header}
      <FilterBar />

      {error && !data && (
        <div className="card">
          <ErrorBlock message={error.message || 'Could not load product analytics.'} onRetry={listQuery.reload} />
        </div>
      )}

      {error && data && (
        <div className="inline-error" role="alert">
          <AlertCircle size={16} />
          <span>{error.message || 'Could not refresh product analytics.'}</span>
          <button type="button" className="inline-error-btn" onClick={listQuery.reload}>
            <RefreshCw size={13} /> Retry
          </button>
        </div>
      )}

      {!data && loading && (
        <div className="card">
          <LoadingBlock label="Ranking your products…" rows={4} />
        </div>
      )}

      {data && noFilteredSales && !loading && (
        <div className="card">
          <EmptyBlock
            icon={Search}
            title="No sales match these filters"
            message="Widen the date range or clear the product and category filters to bring products back into view."
            action={
              <button type="button" className="btn btn-primary" onClick={resetFilters}>
                <RefreshCw size={15} /> Clear all filters
              </button>
            }
          />
        </div>
      )}

      {data && !noFilteredSales && (
        <div className={`dash-body ${loading ? 'is-refreshing' : ''}`}>
          <section className="pa-summary" aria-label="Product summary">
            {summaryCards.map((card) => {
              const Icon = card.icon;
              return (
                <article className={`pa-card pa-${card.tone}`} key={card.key}>
                  <div className="pa-card-top">
                    <span className="pa-icon">
                      <Icon size={18} />
                    </span>
                    <span className="pa-label">{card.label}</span>
                  </div>
                  <strong className={`pa-value ${card.compact ? 'is-name' : ''}`}>{card.value}</strong>
                  <span className="pa-sub">{card.sub}</span>
                </article>
              );
            })}
          </section>

          {lossCount > 0 && (
            <div className="loss-banner" role="status">
              <span className="loss-banner-icon">
                <TriangleAlert size={19} />
              </span>
              <div className="loss-banner-text">
                <strong>
                  {lossCount} loss-making product{lossCount > 1 ? 's' : ''} detected in this view
                </strong>
                <p>
                  These styles sell below their cost price and drag down profit. Review pricing or supplier costs
                  before reordering.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-sm loss-banner-btn"
                onClick={() => {
                  updateParams({ status: status === 'loss' ? '' : 'loss' });
                  setPage(1);
                }}
              >
                {status === 'loss' ? 'Show all statuses' : 'Show loss-making only'}
              </button>
            </div>
          )}

          <article className="card chart-card">
            <div className="card-head">
              <div>
                <h2 className="card-title">Revenue leaders</h2>
                <p className="card-sub">Top {chart?.count || 8} products by revenue · bar colour reflects margin health</p>
              </div>
              <div className="chart-legend" aria-hidden="true">
                <span>
                  <i className="legend-dot dot-violet" /> Healthy
                </span>
                <span>
                  <i className="legend-dot dot-amber" /> Low margin
                </span>
                <span>
                  <i className="legend-dot dot-red" /> Loss-making
                </span>
              </div>
            </div>
            {chart ? (
              <ChartCanvas
                type="bar"
                data={chart.data}
                options={chart.options}
                height={chartHeight}
                ariaLabel="Horizontal bar chart of top products by revenue"
              />
            ) : (
              <div className="chart-placeholder">
                <BarChart3 size={22} />
                <span>{chartQuery.loading ? 'Loading chart…' : 'No product revenue to chart for these filters.'}</span>
              </div>
            )}
          </article>

          <article className="card">
            <div className="card-head pa-table-head">
              <div>
                <h2 className="card-title">Product performance</h2>
                <p className="card-sub">Click any column heading to sort. Margin below 25% is flagged as low.</p>
              </div>
            </div>

            <div className="table-tools">
              <div className="search-box">
                <Search size={16} className="search-box-icon" />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  placeholder="Search products or categories…"
                  aria-label="Search products"
                />
                {searchInput && (
                  <button
                    type="button"
                    className="search-clear"
                    onClick={() => {
                      setSearchInput('');
                      setSearch('');
                    }}
                    aria-label="Clear search"
                  >
                    <X size={15} />
                  </button>
                )}
              </div>

              <label className="select-inline">
                <span>Status</span>
                <select
                  value={status}
                  onChange={(event) => {
                    updateParams({ status: event.target.value });
                    setPage(1);
                  }}
                >
                  {STATUS_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="select-inline">
                <span>Rows</span>
                <select
                  value={perPage}
                  onChange={(event) => {
                    setPerPage(Number(event.target.value));
                    setPage(1);
                  }}
                >
                  {[5, 8, 12, 20].map((size) => (
                    <option key={size} value={size}>
                      {size} per page
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {activeFilterCount > 0 && (
              <p className="table-context">
                Showing products from the filtered period · {filterOptions.categories.length} categories in dataset
              </p>
            )}

            {noMatches ? (
              <EmptyBlock
                icon={Search}
                title="No products match your search"
                message={
                  status
                    ? 'Try a different search term or switch the status filter back to “All statuses”.'
                    : 'Try a shorter or different search term.'
                }
                action={
                  <button type="button" className="btn btn-primary btn-sm" onClick={clearSearchAndStatus}>
                    <RefreshCw size={14} /> Clear search &amp; status
                  </button>
                }
              />
            ) : (
              <>
                <div className="table-scroll">
                  <table className="data-table pa-table">
                    <thead>
                      <tr>
                        <th>
                          <button
                            type="button"
                            className={`th-sort ${sort === 'product_name' ? 'is-sorted' : ''}`}
                            onClick={() => handleSort('product_name')}
                          >
                            Product <SortIndicator column="product_name" activeSort={sort} order={order} />
                          </button>
                        </th>
                        <th>
                          <button
                            type="button"
                            className={`th-sort ${sort === 'category' ? 'is-sorted' : ''}`}
                            onClick={() => handleSort('category')}
                          >
                            Category <SortIndicator column="category" activeSort={sort} order={order} />
                          </button>
                        </th>
                        <th className="num">
                          <button
                            type="button"
                            className={`th-sort ${sort === 'units_sold' ? 'is-sorted' : ''}`}
                            onClick={() => handleSort('units_sold')}
                          >
                            Units sold <SortIndicator column="units_sold" activeSort={sort} order={order} />
                          </button>
                        </th>
                        <th className="num">
                          <button
                            type="button"
                            className={`th-sort ${sort === 'orders' ? 'is-sorted' : ''}`}
                            onClick={() => handleSort('orders')}
                          >
                            Orders <SortIndicator column="orders" activeSort={sort} order={order} />
                          </button>
                        </th>
                        <th className="num">
                          <button
                            type="button"
                            className={`th-sort ${sort === 'revenue' ? 'is-sorted' : ''}`}
                            onClick={() => handleSort('revenue')}
                          >
                            Revenue <SortIndicator column="revenue" activeSort={sort} order={order} />
                          </button>
                        </th>
                        <th className="num">
                          <button
                            type="button"
                            className={`th-sort ${sort === 'profit' ? 'is-sorted' : ''}`}
                            onClick={() => handleSort('profit')}
                          >
                            Profit <SortIndicator column="profit" activeSort={sort} order={order} />
                          </button>
                        </th>
                        <th className="num">
                          <button
                            type="button"
                            className={`th-sort ${sort === 'margin_pct' ? 'is-sorted' : ''}`}
                            onClick={() => handleSort('margin_pct')}
                          >
                            Margin <SortIndicator column="margin_pct" activeSort={sort} order={order} />
                          </button>
                        </th>
                        <th className="num">
                          <button
                            type="button"
                            className={`th-sort ${sort === 'share_pct' ? 'is-sorted' : ''}`}
                            onClick={() => handleSort('share_pct')}
                          >
                            Revenue share <SortIndicator column="share_pct" activeSort={sort} order={order} />
                          </button>
                        </th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((item) => (
                        <tr key={item.product_name} className={item.profit < 0 ? 'row-loss' : ''}>
                          <td>
                            <div className="cell-product">
                              <strong>{item.product_name}</strong>
                              <small>
                                Avg sell {fmtCurrency(item.avg_selling_price, { cents: true })} · cost{' '}
                                {fmtCurrency(item.avg_cost_price, { cents: true })}
                              </small>
                            </div>
                          </td>
                          <td>
                            <span className="category-chip">{item.category}</span>
                          </td>
                          <td className="num">{fmtNumber(item.units_sold)}</td>
                          <td className="num">{fmtNumber(item.orders)}</td>
                          <td className="num">
                            <strong>{fmtCurrency(item.revenue)}</strong>
                          </td>
                          <td className={`num ${item.profit < 0 ? 'text-red' : ''}`}>
                            <strong>{fmtCurrency(item.profit)}</strong>
                          </td>
                          <td
                            className={`num ${
                              item.margin_pct < 0 ? 'text-red' : item.margin_pct < 25 ? 'text-amber' : 'text-green'
                            }`}
                          >
                            <strong>{fmtPercent(item.margin_pct, { digits: 1 })}</strong>
                          </td>
                          <td className="num">{fmtPercent(item.share_pct, { digits: 1 })}</td>
                          <td>
                            <StatusBadge status={item.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="table-foot">
                  <span className="table-foot-info">
                    Showing <strong>{startIndex}</strong>–<strong>{endIndex}</strong> of <strong>{total}</strong>{' '}
                    product{total === 1 ? '' : 's'}
                    {search ? ` matching “${search}”` : ''}
                  </span>
                  <div className="pager" role="navigation" aria-label="Product table pagination">
                    <button
                      type="button"
                      className="pager-btn"
                      disabled={currentPage <= 1}
                      onClick={() => setPage(currentPage - 1)}
                      aria-label="Previous page"
                    >
                      <ChevronLeft size={16} />
                    </button>
                    {pageNumbers(currentPage, pages).map((entry) =>
                      typeof entry === 'number' ? (
                        <button
                          type="button"
                          key={entry}
                          className={`pager-num ${entry === currentPage ? 'is-active' : ''}`}
                          onClick={() => setPage(entry)}
                          aria-current={entry === currentPage ? 'page' : undefined}
                        >
                          {entry}
                        </button>
                      ) : (
                        <span className="pager-gap" key={entry}>
                          …
                        </span>
                      ),
                    )}
                    <button
                      type="button"
                      className="pager-btn"
                      disabled={currentPage >= pages}
                      onClick={() => setPage(currentPage + 1)}
                      aria-label="Next page"
                    >
                      <ChevronRight size={16} />
                    </button>
                  </div>
                </div>
              </>
            )}
          </article>
        </div>
      )}
    </div>
  );
}
