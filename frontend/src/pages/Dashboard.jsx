import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CalendarRange,
  CheckCircle2,
  CircleDollarSign,
  Filter,
  Info,
  Lightbulb,
  Percent,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Tag,
  TrendingUp,
  TriangleAlert,
  Wallet,
} from 'lucide-react';
import FilterBar from '../components/FilterBar.jsx';
import ReportMenu from '../components/ReportMenu.jsx';
import ChartCanvas from '../components/ChartCanvas.jsx';
import { DeltaPill, EmptyBlock, ErrorBlock, LoadingBlock, StatusBadge } from '../components/ui.jsx';
import { useApp } from '../context/AppContext.jsx';
import { useApiQuery } from '../hooks/useApiQuery.js';
import {
  CHART_COLORS,
  fmtCurrency,
  fmtDate,
  fmtNumber,
  fmtPercent,
  fmtSignedPercent,
} from '../lib/format.js';

const INSIGHT_META = {
  positive: { icon: TrendingUp, label: 'Positive signal' },
  warning: { icon: TriangleAlert, label: 'Needs attention' },
  opportunity: { icon: Lightbulb, label: 'Opportunity' },
  neutral: { icon: Info, label: 'Observation' },
};

function buildLineChart(rows) {
  return {
    data: {
      labels: rows.map((row) => row.label),
      datasets: [
        {
          label: 'Revenue',
          data: rows.map((row) => row.revenue),
          borderColor: '#7c3aed',
          backgroundColor: 'rgba(124, 58, 237, 0.10)',
          fill: true,
          tension: 0.38,
          borderWidth: 2.6,
          pointRadius: 0,
          pointHoverRadius: 5,
          pointHoverBackgroundColor: '#7c3aed',
          pointHoverBorderColor: '#ffffff',
          pointHoverBorderWidth: 2,
        },
        {
          label: 'Profit',
          data: rows.map((row) => row.profit),
          borderColor: '#14b8a6',
          backgroundColor: 'rgba(20, 184, 166, 0.08)',
          fill: false,
          tension: 0.38,
          borderWidth: 2.4,
          borderDash: [6, 5],
          pointRadius: 0,
          pointHoverRadius: 5,
          pointHoverBackgroundColor: '#14b8a6',
          pointHoverBorderColor: '#ffffff',
          pointHoverBorderWidth: 2,
        },
      ],
    },
    options: {
      responsive: true,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        tooltip: {
          callbacks: {
            label: (context) => ` ${context.dataset.label}: ${fmtCurrency(context.parsed.y, { cents: true })}`,
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          border: { display: false },
          ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 8, font: { weight: '600' }, padding: 6 },
        },
        y: {
          beginAtZero: true,
          grace: '10%',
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

export default function Dashboard() {
  const { active, filters, loadingDatasets, datasetsError, refreshDatasets, resetFilters, activeFilterCount } =
    useApp();

  const queryParams = {
    start_date: filters.start_date,
    end_date: filters.end_date,
    product: filters.product,
    category: filters.category,
  };

  const { data, loading, error, reload } = useApiQuery('/dashboard', queryParams, { enabled: Boolean(active) });

  const trendChart = useMemo(
    () => (data?.has_data ? buildLineChart(data.monthly_trends) : null),
    [data],
  );

  const categoryChart = useMemo(() => {
    if (!data?.has_data) return null;
    const rows = data.category_sales;
    const shareByCategory = Object.fromEntries(rows.map((row) => [row.category, row.share_pct]));
    return {
      data: {
        labels: rows.map((row) => row.category),
        datasets: [
          {
            data: rows.map((row) => row.revenue),
            backgroundColor: rows.map((_, index) => CHART_COLORS[index % CHART_COLORS.length]),
            borderColor: '#ffffff',
            borderWidth: 3,
            hoverOffset: 8,
            spacing: 2,
          },
        ],
      },
      options: {
        cutout: '70%',
        layout: { padding: 6 },
        plugins: {
          centerText: {
            label: 'Total revenue',
            value: fmtCurrency(data.kpis.total_revenue, { compact: true }),
          },
          tooltip: {
            callbacks: {
              label: (context) =>
                ` ${context.label}: ${fmtCurrency(context.parsed, { cents: true })} (${fmtPercent(
                  shareByCategory[context.label],
                  { digits: 1 },
                )})`,
            },
          },
        },
      },
    };
  }, [data]);

  const header = (
    <div className="page-head">
      <div>
        <p className="eyebrow">
          <Sparkles size={14} /> Live analytics
        </p>
        <h1 className="page-title">Sales Dashboard</h1>
        <p className="page-sub">
          Revenue, profit, orders and product performance — calculated live from your active dataset.
        </p>
      </div>
      <div className="page-actions">
        <ReportMenu />
      </div>
    </div>
  );

  if (loadingDatasets && !active) {
    return (
      <div className="page-stack">
        {header}
        <div className="card">
          <LoadingBlock label="Connecting to your dataset…" />
        </div>
      </div>
    );
  }

  if (datasetsError && !active) {
    return (
      <div className="page-stack">
        {header}
        <div className="card">
          <ErrorBlock
            title="Could not load your dataset"
            message={datasetsError}
            onRetry={() => refreshDatasets()}
          />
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
            icon={Filter}
            title="No dataset is active yet"
            message="Upload a CSV or Excel sales file, or load the built-in demo dataset to explore the dashboard."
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

  const kpis = data?.kpis;
  const monthly = data?.monthly_trends || [];
  const categories = data?.category_sales || [];
  const products = data?.products || [];
  const insights = data?.insights || [];
  const stock = data?.stock_recommendations || [];
  const stockSummary = data?.stock_summary || {};
  const recentOrders = data?.recent_orders || [];
  const lossProducts = data?.loss_making_products || [];
  const prevLabel = monthly.length >= 2 ? monthly[monthly.length - 2].label : null;
  const deltaLabel = prevLabel ? `vs ${prevLabel}` : 'Needs 2+ months';
  const dataset = data?.dataset || active;
  const viewStart = data?.filters?.start_date || dataset.date_min;
  const viewEnd = data?.filters?.end_date || dataset.date_max;

  const kpiCards = kpis
    ? [
        {
          key: 'revenue',
          label: 'Total Revenue',
          value: fmtCurrency(kpis.total_revenue),
          icon: Wallet,
          tone: 'violet',
          delta: kpis.revenue_growth_pct,
          note: deltaLabel,
        },
        {
          key: 'profit',
          label: 'Total Profit',
          value: fmtCurrency(kpis.total_profit),
          icon: CircleDollarSign,
          tone: 'teal',
          delta: kpis.profit_growth_pct,
          note: deltaLabel,
        },
        {
          key: 'orders',
          label: 'Total Orders',
          value: fmtNumber(kpis.total_orders),
          icon: ShoppingBag,
          tone: 'pink',
          delta: kpis.orders_growth_pct,
          note: deltaLabel,
        },
        {
          key: 'margin',
          label: 'Profit Margin',
          value: fmtPercent(kpis.profit_margin, { digits: 1 }),
          icon: Percent,
          tone: 'amber',
          delta: kpis.margin_change_pts,
          deltaUnit: 'pts',
          note: deltaLabel,
        },
      ]
    : [];

  const bestMonthRow = monthly.length ? monthly.reduce((best, row) => (row.revenue > best.revenue ? row : best), monthly[0]) : null;
  const totalLoss = lossProducts.reduce((sum, item) => sum + Number(item.profit || 0), 0);
  const topUnitsMax = Math.max(1, ...data?.top_products?.map((item) => item.units_sold) || [1]);
  const leastUnitsMax = Math.max(1, ...data?.least_products?.map((item) => item.units_sold) || [1]);
  const maintainCount = stockSummary.maintain_count ?? 0;

  return (
    <div className="page-stack">
      {header}
      <FilterBar />

      {error && (
        <div className="inline-error" role="alert">
          <AlertCircle size={16} />
          <span>{error.message || 'Could not refresh the dashboard.'}</span>
          <button type="button" className="inline-error-btn" onClick={reload}>
            <RefreshCw size={13} /> Retry
          </button>
        </div>
      )}

      {!data && loading && (
        <div className="card">
          <LoadingBlock label="Crunching your sales numbers…" rows={4} />
        </div>
      )}

      {data && loading && (
        <div className="refresh-banner" role="status">
          <RefreshCw size={14} className="spin" /> Updating analytics for your filters…
        </div>
      )}

      {data && !data.has_data && !loading && (
        <div className="card">
          <EmptyBlock
            icon={Filter}
            title="No sales match these filters"
            message="Try widening the date range, choosing another product or clearing the filters to see results again."
            action={
              <button type="button" className="btn btn-primary" onClick={resetFilters}>
                <RefreshCw size={15} /> Clear all filters
              </button>
            }
          />
        </div>
      )}

      {data && data.has_data && kpis && (
        <div className={`dash-body ${loading ? 'is-refreshing' : ''}`}>
          <section className="kpi-grid" aria-label="Key performance indicators">
            {kpiCards.map((card) => {
              const Icon = card.icon;
              return (
                <article className={`kpi-card kpi-${card.tone}`} key={card.key}>
                  <div className="kpi-top">
                    <span className="kpi-icon">
                      <Icon size={20} />
                    </span>
                    <span className="kpi-label">{card.label}</span>
                  </div>
                  <div className="kpi-value">{card.value}</div>
                  <div className="kpi-foot">
                    <DeltaPill value={card.delta} unit={card.deltaUnit || '%'} label={card.note} />
                    <span className="kpi-note">{card.note}</span>
                  </div>
                </article>
              );
            })}
          </section>

          <section className="mini-stats card" aria-label="Additional period metrics">
            <div className="mini-stat">
              <span className="mini-stat-label">Average order value</span>
              <strong>{fmtCurrency(kpis.avg_order_value, { cents: true })}</strong>
            </div>
            <div className="mini-stat">
              <span className="mini-stat-label">Units sold</span>
              <strong>{fmtNumber(kpis.total_units)}</strong>
            </div>
            <div className="mini-stat">
              <span className="mini-stat-label">Top category</span>
              <strong>{kpis.top_category || '—'}</strong>
            </div>
            <div className="mini-stat">
              <span className="mini-stat-label">Best month</span>
              <strong>{kpis.best_month || '—'}</strong>
            </div>
            <div className="mini-stat">
              <span className="mini-stat-label">Loss-making products</span>
              <strong className={kpis.loss_making_products > 0 ? 'text-red' : 'text-green'}>
                {fmtNumber(kpis.loss_making_products)}
              </strong>
            </div>
          </section>

          <section className="dash-charts">
            <article className="card chart-card">
              <div className="card-head">
                <div>
                  <h2 className="card-title">Monthly sales trends</h2>
                  <p className="card-sub">
                    Revenue and profit by month · {fmtDate(viewStart)} – {fmtDate(viewEnd)}
                  </p>
                </div>
                <div className="chart-legend" aria-hidden="true">
                  <span>
                    <i className="legend-dot dot-violet" /> Revenue
                  </span>
                  <span>
                    <i className="legend-dot dot-teal" /> Profit
                  </span>
                </div>
              </div>
              <ChartCanvas
                type="line"
                data={trendChart.data}
                options={trendChart.options}
                height={320}
                ariaLabel="Line chart showing monthly revenue and profit"
              />
            </article>

            <article className="card chart-card">
              <div className="card-head">
                <div>
                  <h2 className="card-title">Category-wise sales</h2>
                  <p className="card-sub">Share of revenue by category</p>
                </div>
              </div>
              <div className="category-body">
                <div className="doughnut-wrap">
                  <ChartCanvas
                    type="doughnut"
                    data={categoryChart.data}
                    options={categoryChart.options}
                    height={228}
                    ariaLabel="Doughnut chart showing revenue share by category"
                  />
                </div>
                <ul className="category-legend">
                  {categories.map((category, index) => (
                    <li key={category.category}>
                      <span
                        className="cat-dot"
                        style={{ background: CHART_COLORS[index % CHART_COLORS.length] }}
                      />
                      <span className="cat-name">{category.category}</span>
                      <span className="cat-share">{fmtPercent(category.share_pct, { digits: 1 })}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </article>
          </section>

          <section className="dash-products" aria-label="Product highlights">
            <article className="card rank-card">
              <div className="card-head">
                <div>
                  <h2 className="card-title">Top-selling products</h2>
                  <p className="card-sub">Highest unit volume in this view</p>
                </div>
                <span className="badge badge-violet">Best sellers</span>
              </div>
              <ol className="rank-list">
                {data.top_products.map((product, index) => (
                  <li className="rank-item" key={product.product_name}>
                    <span className={`rank-no ${index === 0 ? 'is-first' : ''}`}>{index + 1}</span>
                    <div className="rank-main">
                      <div className="rank-row">
                        <strong>{product.product_name}</strong>
                        <span className="rank-value">{fmtNumber(product.units_sold)} units</span>
                      </div>
                      <div className="rank-meta">
                        <span>{product.category}</span>
                        <span>{fmtCurrency(product.revenue)} revenue</span>
                        <span>{fmtPercent(product.margin_pct, { digits: 1 })} margin</span>
                      </div>
                      <div className="bar-track">
                        <span
                          className="bar-fill bar-violet"
                          style={{ width: `${Math.max(8, (product.units_sold / topUnitsMax) * 100)}%` }}
                        />
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
              <Link to="/products" className="card-link">
                Explore product analytics <ArrowRight size={15} />
              </Link>
            </article>

            <article className="card rank-card">
              <div className="card-head">
                <div>
                  <h2 className="card-title">Least-selling products</h2>
                  <p className="card-sub">Lowest unit volume in this view</p>
                </div>
                <span className="badge badge-amber">Slow movers</span>
              </div>
              <ol className="rank-list">
                {data.least_products.map((product, index) => (
                  <li className="rank-item" key={product.product_name}>
                    <span className="rank-no rank-no-amber">{index + 1}</span>
                    <div className="rank-main">
                      <div className="rank-row">
                        <strong>{product.product_name}</strong>
                        <span className="rank-value">{fmtNumber(product.units_sold)} units</span>
                      </div>
                      <div className="rank-meta">
                        <span>{product.category}</span>
                        <span>{fmtCurrency(product.revenue)} revenue</span>
                        <span>{fmtPercent(product.margin_pct, { digits: 1 })} margin</span>
                      </div>
                      <div className="bar-track">
                        <span
                          className="bar-fill bar-amber"
                          style={{ width: `${Math.max(8, (product.units_sold / leastUnitsMax) * 100)}%` }}
                        />
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
              <Link to="/products?sort=units_sold&order=asc" className="card-link">
                See slow movers in detail <ArrowRight size={15} />
              </Link>
            </article>

            <article className={`card rank-card loss-card ${lossProducts.length ? 'has-loss' : ''}`}>
              <div className="card-head">
                <div>
                  <h2 className="card-title">Loss-making products</h2>
                  <p className="card-sub">Selling below cost price</p>
                </div>
                <span className={`badge ${lossProducts.length ? 'badge-red' : 'badge-green'}`}>
                  {lossProducts.length ? `${lossProducts.length} flagged` : 'All clear'}
                </span>
              </div>

              {lossProducts.length > 0 ? (
                <>
                  <div className="loss-summary">
                    <span className="loss-summary-icon">
                      <TriangleAlert size={20} />
                    </span>
                    <div>
                      <strong>−{fmtCurrency(Math.abs(totalLoss))}</strong>
                      <small>
                        Combined loss across {lossProducts.length} product{lossProducts.length > 1 ? 's' : ''}
                      </small>
                    </div>
                  </div>
                  <ul className="loss-list">
                    {lossProducts.map((product) => (
                      <li key={product.product_name}>
                        <div>
                          <strong>{product.product_name}</strong>
                          <small>
                            {product.category} · {fmtNumber(product.units_sold)} units sold
                          </small>
                        </div>
                        <div className="loss-figures">
                          <strong>−{fmtCurrency(Math.abs(product.profit))}</strong>
                          <small>{fmtPercent(product.margin_pct, { digits: 1 })} margin</small>
                        </div>
                      </li>
                    ))}
                  </ul>
                  <p className="loss-tip">
                    <Lightbulb size={14} /> Raise prices, renegotiate supply costs or pause reorders until these
                    styles are profitable.
                  </p>
                </>
              ) : (
                <div className="all-clear">
                  <span className="all-clear-icon">
                    <CheckCircle2 size={26} />
                  </span>
                  <strong>Healthy pricing</strong>
                  <p>Every product in this view sells above its cost price. Keep monitoring margins as costs change.</p>
                </div>
              )}
              <Link to="/products?status=loss" className="card-link">
                Review in product analytics <ArrowRight size={15} />
              </Link>
            </article>
          </section>

          <section className="dash-section" aria-label="Automatic business insights">
            <article className="card">
              <div className="card-head">
                <div>
                  <h2 className="card-title title-with-icon">
                    <span className="title-icon">
                      <Lightbulb size={17} />
                    </span>
                    Automatic business insights
                  </h2>
                  <p className="card-sub">
                    {data.insight_summary?.total_insights ?? insights.length} insights generated from the current
                    view · {data.insight_summary?.high_priority ?? 0} high priority
                  </p>
                </div>
              </div>
              <div className="insights-grid">
                {insights.map((insight, index) => {
                  const meta = INSIGHT_META[insight.type] || INSIGHT_META.neutral;
                  const Icon = meta.icon;
                  return (
                    <article className={`insight-card insight-${insight.type}`} key={`${insight.title}-${index}`}>
                      <div className="insight-top">
                        <span className="insight-icon">
                          <Icon size={17} />
                        </span>
                        <span className="insight-type">{meta.label}</span>
                        <StatusBadge status={insight.priority} />
                      </div>
                      <h3>{insight.title}</h3>
                      <p>{insight.description}</p>
                      <div className="insight-action">
                        <ArrowRight size={14} />
                        <span>{insight.action}</span>
                      </div>
                      {insight.metric && <span className="insight-metric">{insight.metric}</span>}
                    </article>
                  );
                })}
              </div>
            </article>
          </section>

          <section className="dash-section" aria-label="Stock recommendations">
            <article className="card">
              <div className="card-head stock-head">
                <div>
                  <h2 className="card-title">Stock recommendations</h2>
                  <p className="card-sub">
                    Suggested units to stock next month based on recent demand velocity, trend and margin.
                  </p>
                </div>
                <div className="stock-chips">
                  <span className="badge badge-green">Increase stock {stockSummary.increase_count ?? 0}</span>
                  <span className="badge badge-violet">Maintain stock {maintainCount}</span>
                  <span className="badge badge-amber">Reduce {stockSummary.reduce_count ?? 0}</span>
                  <span className="badge badge-red">Review pricing {stockSummary.review_count ?? 0}</span>
                </div>
              </div>
              <div className="table-scroll table-scroll-tall">
                <table className="data-table stock-table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th className="num">Units sold</th>
                      <th className="num">Recent trend</th>
                      <th className="num">Avg / month</th>
                      <th className="num">Next-month forecast</th>
                      <th className="num">Suggested stock</th>
                      <th>Recommendation</th>
                      <th>Priority</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stock.map((item) => (
                      <tr key={item.product_name} title={item.reason}>
                        <td>
                          <div className="cell-product">
                            <strong>{item.product_name}</strong>
                            <small>{item.category}</small>
                          </div>
                        </td>
                        <td className="num">{fmtNumber(item.units_sold)}</td>
                        <td
                          className={`num trend-cell ${
                            item.trend_pct > 0 ? 'is-up' : item.trend_pct < 0 ? 'is-down' : ''
                          }`}
                        >
                          {fmtSignedPercent(item.trend_pct)}
                        </td>
                        <td className="num">{item.avg_monthly_units.toFixed(1)}</td>
                        <td className="num">{fmtNumber(item.forecast_units)}</td>
                        <td className="num">
                          <strong>{fmtNumber(item.suggested_stock_units)}</strong> units
                        </td>
                        <td>
                          <StatusBadge status={item.recommendation} />
                        </td>
                        <td>
                          <StatusBadge status={item.priority} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="table-hint">
                <Info size={14} /> Hover any row to read the reasoning behind that recommendation.
              </p>
            </article>
          </section>

          <section className="dash-bottom" aria-label="Recent orders and period summary">
            <article className="card">
              <div className="card-head">
                <div>
                  <h2 className="card-title">Recent orders</h2>
                  <p className="card-sub">Latest orders in the current view</p>
                </div>
              </div>
              <div className="table-scroll">
                <table className="data-table compact-table">
                  <thead>
                    <tr>
                      <th>Order</th>
                      <th>Date</th>
                      <th className="num">Items</th>
                      <th className="num">Units</th>
                      <th className="num">Revenue</th>
                      <th className="num">Profit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentOrders.map((order) => (
                      <tr key={order.order_id}>
                        <td>
                          <strong className="mono">{order.order_id}</strong>
                        </td>
                        <td>{fmtDate(order.date)}</td>
                        <td className="num">{order.items}</td>
                        <td className="num">{order.units}</td>
                        <td className="num">{fmtCurrency(order.revenue, { cents: true })}</td>
                        <td className={`num ${order.profit < 0 ? 'text-red' : ''}`}>
                          {fmtCurrency(order.profit, { cents: true })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </article>

            <article className="card glance-card">
              <div className="card-head">
                <div>
                  <h2 className="card-title">Period at a glance</h2>
                  <p className="card-sub">Coverage &amp; profitability of this view</p>
                </div>
              </div>
              <dl className="glance-list">
                <div>
                  <dt>
                    <CalendarRange size={15} /> Date range
                  </dt>
                  <dd>
                    {fmtDate(viewStart)} – {fmtDate(viewEnd)}
                  </dd>
                </div>
                <div>
                  <dt>
                    <Wallet size={15} /> Total cost of goods
                  </dt>
                  <dd>{fmtCurrency(kpis.total_cost)}</dd>
                </div>
                <div>
                  <dt>
                    <ShoppingBag size={15} /> Average order value
                  </dt>
                  <dd>{fmtCurrency(kpis.avg_order_value, { cents: true })}</dd>
                </div>
                <div>
                  <dt>
                    <Tag size={15} /> Top category
                  </dt>
                  <dd>{kpis.top_category || '—'}</dd>
                </div>
                <div>
                  <dt>
                    <TrendingUp size={15} /> Best month
                  </dt>
                  <dd>
                    {bestMonthRow
                      ? `${bestMonthRow.label} · ${fmtCurrency(bestMonthRow.revenue)}`
                      : kpis.best_month || '—'}
                  </dd>
                </div>
              </dl>
              <div className="glance-actions">
                <Link to="/forecast" className="btn btn-primary btn-sm">
                  <TrendingUp size={15} /> View sales forecast
                </Link>
                <Link to="/products" className="btn btn-ghost btn-sm">
                  Product analytics <ArrowRight size={14} />
                </Link>
              </div>
            </article>
          </section>
        </div>
      )}
    </div>
  );
}
