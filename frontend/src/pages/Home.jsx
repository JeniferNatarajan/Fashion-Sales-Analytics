import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  Gauge,
  Layers,
  LayoutDashboard,
  Lightbulb,
  LineChart,
  PieChart,
  Shirt,
  SlidersHorizontal,
  Sparkles,
  Target,
  TrendingUp,
  TriangleAlert,
  UploadCloud,
  Zap,
} from 'lucide-react';
import ChartCanvas from '../components/ChartCanvas.jsx';
import Logo from '../components/Logo.jsx';
import { useApiQuery } from '../hooks/useApiQuery.js';
import { fmtCurrency, fmtDate, fmtNumber, fmtPercent } from '../lib/format.js';

const FEATURE_CARDS = [
  {
    icon: Gauge,
    tone: 'violet',
    title: 'Automatic KPIs',
    text: 'Revenue, profit, orders, profit margin, average order value and units sold — recalculated instantly from your rows.',
  },
  {
    icon: LineChart,
    tone: 'teal',
    title: 'Monthly sales trends',
    text: 'Interactive line charts compare revenue and profit month over month so momentum is impossible to miss.',
  },
  {
    icon: PieChart,
    tone: 'pink',
    title: 'Category-wise sales',
    text: 'A doughnut chart shows each category’s revenue share, with profit margins one filter away.',
  },
  {
    icon: BarChart3,
    tone: 'amber',
    title: 'Top & least sellers',
    text: 'Ranked lists and a sortable product table reveal your hero styles and the slow movers holding stock back.',
  },
  {
    icon: TriangleAlert,
    tone: 'red',
    title: 'Loss-making alerts',
    text: 'Any style selling below cost is flagged with its exact loss, margin and units sold so you can fix pricing.',
  },
  {
    icon: SlidersHorizontal,
    tone: 'indigo',
    title: 'Smart filters',
    text: 'Slice by date range, category or product. Every chart, insight, stock suggestion and report follows your selection.',
  },
  {
    icon: TrendingUp,
    tone: 'violet',
    title: 'Next-month forecasting',
    text: 'A transparent linear-trend projection for the next three months, complete with an 80% confidence band.',
  },
  {
    icon: Download,
    tone: 'teal',
    title: 'Downloadable reports',
    text: 'Export a full multi-sheet Excel workbook in one click, or focused CSV extracts for any analysis.',
  },
];

const PAGES = [
  {
    to: '/dashboard',
    icon: LayoutDashboard,
    title: 'Dashboard',
    text: 'KPIs, monthly trends, category mix, top and least sellers, loss alerts, automatic insights and stock guidance.',
    cta: 'Open dashboard',
  },
  {
    to: '/upload',
    icon: UploadCloud,
    title: 'Upload Data',
    text: 'Drag-and-drop CSV and Excel uploads with row-level validation, downloadable samples, dataset switching and report history.',
    cta: 'Upload a file',
  },
  {
    to: '/products',
    icon: Shirt,
    title: 'Product Analytics',
    text: 'A searchable, sortable view of every product with revenue leaders, margin health, filters and pagination.',
    cta: 'Analyse products',
  },
  {
    to: '/forecast',
    icon: TrendingUp,
    title: 'Sales Forecast',
    text: 'Next-month revenue, profit, orders and units with confidence ranges, model metrics and clear assumptions.',
    cta: 'View forecast',
  },
];

const STEPS = [
  {
    no: '01',
    icon: UploadCloud,
    title: 'Upload your sales file',
    text: 'Drop in a CSV or Excel export with date, product, category, quantity, selling price, cost price and order ID — or start with the built-in demo dataset.',
  },
  {
    no: '02',
    icon: Sparkles,
    title: 'Get instant analytics',
    text: 'FashionPulse validates and stores every row, then builds your KPIs, charts, product rankings, loss alerts, insights and stock recommendations automatically.',
  },
  {
    no: '03',
    icon: Target,
    title: 'Act and plan ahead',
    text: 'Reprice or discontinue loss-makers, restock best sellers with suggested quantities, review next month’s forecast and export reports for your team.',
  },
];

export default function Home() {
  const { data: preview } = useApiQuery('/dashboard', {});

  const kpis = preview?.has_data ? preview.kpis : null;
  const topSeller = preview?.has_data ? preview.top_products?.[0] : null;
  const lossCount = preview?.has_data ? preview.loss_making_products?.length || 0 : null;
  const nextForecast = preview?.has_data ? preview.monthly_trends?.slice(-1)[0] : null;

  const sparkline = useMemo(() => {
    const rows = preview?.monthly_trends || [];
    if (!rows.length) return null;
    return {
      data: {
        labels: rows.map((row) => row.label),
        datasets: [
          {
            label: 'Revenue',
            data: rows.map((row) => row.revenue),
            borderColor: '#7c3aed',
            backgroundColor: 'rgba(124, 58, 237, 0.12)',
            fill: true,
            tension: 0.4,
            borderWidth: 2.6,
            pointRadius: 0,
            pointHoverRadius: 4,
          },
          {
            label: 'Profit',
            data: rows.map((row) => row.profit),
            borderColor: '#14b8a6',
            borderDash: [5, 4],
            fill: false,
            tension: 0.4,
            borderWidth: 2.2,
            pointRadius: 0,
            pointHoverRadius: 4,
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
          x: { display: false },
          y: { display: false, beginAtZero: true, grace: '12%' },
        },
      },
    };
  }, [preview]);

  return (
    <div className="landing">
      <a className="skip-link" href="#landing-main">
        Skip to content
      </a>

      <header className="landing-header">
        <div className="landing-header-inner">
          <Link to="/" className="landing-brand" aria-label="FashionPulse home">
            <Logo size={40} />
          </Link>
          <nav className="landing-nav" aria-label="Primary navigation">
            <a href="#features">Features</a>
            <a href="#how-it-works">How it works</a>
            <a href="#workspace">Workspace</a>
          </nav>
          <div className="landing-header-actions">
            <Link to="/dashboard" className="btn btn-primary btn-sm">
              Open dashboard <ArrowRight size={15} />
            </Link>
          </div>
        </div>
      </header>

      <main id="landing-main">
        {/* ---------------------------------------------------------------- Hero */}
        <section className="hero">
          <div className="hero-bg" aria-hidden="true">
            <span className="hero-blob hero-blob-one" />
            <span className="hero-blob hero-blob-two" />
            <span className="hero-grid" />
          </div>

          <div className="hero-inner">
            <div className="hero-copy">
              <span className="hero-badge">
                <Sparkles size={14} /> Smart fashion sales analytics
              </span>
              <h1>
                See what’s <span className="hl-violet">selling</span>. Fix what’s{' '}
                <span className="hl-pink">losing</span>. Forecast what’s{' '}
                <span className="hl-gradient">next</span>.
              </h1>
              <p className="hero-lead">
                FashionPulse turns your CSV and Excel sales files into a live analytics workspace — revenue, profit,
                margins, hero styles, loss-making products, stock guidance and a next-month forecast in seconds.
              </p>
              <div className="hero-actions">
                <Link to="/dashboard" className="btn btn-primary btn-lg">
                  Open the dashboard <ArrowRight size={17} />
                </Link>
                <Link to="/upload" className="btn btn-ghost btn-lg">
                  <UploadCloud size={17} /> Upload your sales data
                </Link>
              </div>
              <ul className="hero-checks">
                <li>
                  <CheckCircle2 size={16} /> CSV &amp; Excel upload
                </li>
                <li>
                  <CheckCircle2 size={16} /> Instant KPIs &amp; charts
                </li>
                <li>
                  <CheckCircle2 size={16} /> Automatic insights
                </li>
                <li>
                  <CheckCircle2 size={16} /> One-click reports
                </li>
              </ul>
            </div>

            <div className="hero-visual">
              <div className="preview-shell">
                <div className="preview-bar">
                  <span className="preview-dots" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                  <span className="preview-url">fashionpulse · live dashboard preview</span>
                  <span className="preview-live">
                    <i /> Live
                  </span>
                </div>

                <div className="preview-body">
                  <div className="preview-head">
                    <div>
                      <strong>Sales overview</strong>
                      <small>
                        {preview?.dataset
                          ? `${preview.dataset.name} · ${fmtDate(preview.dataset.date_min)} – ${fmtDate(preview.dataset.date_max)}`
                          : 'Loading your active dataset…'}
                      </small>
                    </div>
                    <span className="preview-pill">
                      <Sparkles size={13} /> Auto-generated
                    </span>
                  </div>

                  <div className="preview-kpis">
                    <div className="preview-kpi">
                      <span>Total revenue</span>
                      <strong>{kpis ? fmtCurrency(kpis.total_revenue) : '—'}</strong>
                      <small className={kpis?.revenue_growth_pct >= 0 ? 'is-up' : 'is-down'}>
                        {kpis ? `${kpis.revenue_growth_pct >= 0 ? '▲' : '▼'} ${fmtPercent(Math.abs(kpis.revenue_growth_pct))} MoM` : 'Loading…'}
                      </small>
                    </div>
                    <div className="preview-kpi">
                      <span>Total profit</span>
                      <strong>{kpis ? fmtCurrency(kpis.total_profit) : '—'}</strong>
                      <small className={kpis?.profit_growth_pct >= 0 ? 'is-up' : 'is-down'}>
                        {kpis ? `${kpis.profit_growth_pct >= 0 ? '▲' : '▼'} ${fmtPercent(Math.abs(kpis.profit_growth_pct))} MoM` : 'Loading…'}
                      </small>
                    </div>
                    <div className="preview-kpi">
                      <span>Orders</span>
                      <strong>{kpis ? fmtNumber(kpis.total_orders) : '—'}</strong>
                      <small className={kpis?.orders_growth_pct >= 0 ? 'is-up' : 'is-down'}>
                        {kpis ? `${kpis.orders_growth_pct >= 0 ? '▲' : '▼'} ${fmtPercent(Math.abs(kpis.orders_growth_pct))} MoM` : 'Loading…'}
                      </small>
                    </div>
                    <div className="preview-kpi">
                      <span>Profit margin</span>
                      <strong>{kpis ? fmtPercent(kpis.profit_margin, { digits: 1 }) : '—'}</strong>
                      <small className={kpis?.margin_change_pts >= 0 ? 'is-up' : 'is-down'}>
                        {kpis ? `${kpis.margin_change_pts >= 0 ? '▲' : '▼'} ${Math.abs(kpis.margin_change_pts).toFixed(1)} pts MoM` : 'Loading…'}
                      </small>
                    </div>
                  </div>

                  <div className="preview-chart">
                    <div className="preview-chart-head">
                      <div>
                        <strong>Monthly sales trend</strong>
                        <small>Revenue vs profit</small>
                      </div>
                      <div className="preview-chart-legend" aria-hidden="true">
                        <span>
                          <i className="legend-dot dot-violet" /> Revenue
                        </span>
                        <span>
                          <i className="legend-dot dot-teal" /> Profit
                        </span>
                      </div>
                    </div>
                    {sparkline ? (
                      <ChartCanvas
                        type="line"
                        data={sparkline.data}
                        options={sparkline.options}
                        height={150}
                        ariaLabel="Mini line chart of demo monthly revenue and profit"
                      />
                    ) : (
                      <div className="preview-chart-placeholder">Waiting for live demo data…</div>
                    )}
                  </div>
                </div>
              </div>

              <div className="float-card float-seller">
                <span className="float-icon float-icon-violet">
                  <Shirt size={18} />
                </span>
                <div>
                  <small>Best seller by units</small>
                  <strong>{topSeller?.product_name || '—'}</strong>
                  <span>{topSeller ? `${fmtNumber(topSeller.units_sold)} units sold` : 'Loading demo…'}</span>
                </div>
              </div>

              <div className="float-card float-alert">
                <span className="float-icon float-icon-red">
                  <TriangleAlert size={18} />
                </span>
                <div>
                  <small>Pricing alert</small>
                  <strong>{lossCount === null ? '—' : `${lossCount} loss-making products`}</strong>
                  <span>Flagged automatically</span>
                </div>
              </div>
            </div>
          </div>

          <div className="stack-strip">
            <div className="stack-strip-inner">
              <span className="stack-strip-label">Built for reliable analytics</span>
              <span className="stack-item">
                <Layers size={16} /> React + Chart.js frontend
              </span>
              <span className="stack-item">
                <Zap size={16} /> Flask + Pandas API
              </span>
              <span className="stack-item">
                <Database size={16} /> SQLite storage
              </span>
              <span className="stack-item">
                <FileSpreadsheet size={16} /> CSV &amp; Excel ready
              </span>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------------------ Features */}
        <section className="section" id="features">
          <div className="section-inner">
            <div className="section-head">
              <p className="eyebrow">
                <Sparkles size={14} /> Everything in one workspace
              </p>
              <h2>From raw sales file to clear decisions</h2>
              <p>
                No spreadsheet formulas, no pivot tables. FashionPulse does the cleaning, calculating and explaining
                so you can focus on what to stock, what to reprice and what to promote.
              </p>
            </div>

            <div className="bento-top">
              <article className="bento-card bento-violet">
                <span className="bento-icon">
                  <FileSpreadsheet size={24} />
                </span>
                <h3>Upload CSV &amp; Excel in seconds</h3>
                <p>
                  Drag and drop <code>.csv</code>, <code>.xlsx</code> or <code>.xls</code> files with up to 50,000
                  rows. Every upload is checked row by row before it touches your database — missing columns, bad
                  dates and invalid prices are reported with exact row numbers.
                </p>
                <div className="bento-tags">
                  <span>Row-level validation</span>
                  <span>Sample dataset included</span>
                  <span>Switch datasets anytime</span>
                </div>
                <Link to="/upload" className="bento-link">
                  Try an upload <ArrowUpRight size={16} />
                </Link>
              </article>

              <article className="bento-card bento-dark">
                <span className="bento-icon">
                  <Lightbulb size={24} />
                </span>
                <h3>Insights &amp; stock recommendations, written for you</h3>
                <p>
                  FashionPulse explains what changed — momentum, best month, category concentration, margin risk and
                  slow movers — then turns demand into a suggested order quantity for every product next month.
                </p>
                <div className="bento-tags">
                  <span>Plain-language insights</span>
                  <span>Priority levels</span>
                  <span>Suggested units per style</span>
                </div>
                <Link to="/dashboard" className="bento-link bento-link-light">
                  See insights in action <ArrowUpRight size={16} />
                </Link>
              </article>
            </div>

            <div className="features-grid">
              {FEATURE_CARDS.map((feature) => {
                const Icon = feature.icon;
                return (
                  <article className={`feature-card feature-${feature.tone}`} key={feature.title}>
                    <span className="feature-icon">
                      <Icon size={20} />
                    </span>
                    <h3>{feature.title}</h3>
                    <p>{feature.text}</p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* -------------------------------------------------------- How it works */}
        <section className="section section-tinted" id="how-it-works">
          <div className="section-inner">
            <div className="section-head section-head-center">
              <p className="eyebrow">
                <Zap size={14} /> How it works
              </p>
              <h2>Three steps to smarter fashion decisions</h2>
              <p>Your first dashboard is already waiting — the demo dataset loads automatically on first run.</p>
            </div>

            <div className="steps-grid">
              {STEPS.map((step) => {
                const Icon = step.icon;
                return (
                  <article className="step-card" key={step.no}>
                    <div className="step-top">
                      <span className="step-no">{step.no}</span>
                      <span className="step-icon">
                        <Icon size={22} />
                      </span>
                    </div>
                    <h3>{step.title}</h3>
                    <p>{step.text}</p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* ---------------------------------------------------------- Workspace */}
        <section className="section" id="workspace">
          <div className="section-inner">
            <div className="section-head">
              <p className="eyebrow">
                <LayoutDashboard size={14} /> Inside the workspace
              </p>
              <h2>Four focused pages. One source of truth.</h2>
              <p>
                Each page has its own job, and they all read from the same active dataset — so numbers always agree.
              </p>
            </div>

            <div className="pages-grid">
              {PAGES.map((page) => {
                const Icon = page.icon;
                return (
                  <article className="page-card" key={page.to}>
                    <span className="page-card-icon">
                      <Icon size={22} />
                    </span>
                    <h3>{page.title}</h3>
                    <p>{page.text}</p>
                    <Link to={page.to} className="page-card-link">
                      {page.cta} <ArrowRight size={15} />
                    </Link>
                  </article>
                );
              })}
            </div>

            <div className="forecast-peek">
              <div>
                <p className="eyebrow">
                  <TrendingUp size={14} /> Forecast preview
                </p>
                <h3>
                  {nextForecast
                    ? `Latest actual month: ${nextForecast.label} · ${fmtCurrency(nextForecast.revenue)} revenue`
                    : 'A transparent next-month forecast'}
                </h3>
                <p>
                  The Sales Forecast page fits a linear trend to your monthly revenue, projects the next three months
                  and wraps the prediction in an 80% confidence band. Every assumption is shown, so you always know
                  how the number was produced.
                </p>
              </div>
              <Link to="/forecast" className="btn btn-ghost">
                Explore the forecast <ArrowRight size={15} />
              </Link>
            </div>
          </div>
        </section>

        {/* ---------------------------------------------------------------- CTA */}
        <section className="cta-section">
          <div className="cta-card">
            <span className="cta-blob cta-blob-one" aria-hidden="true" />
            <span className="cta-blob cta-blob-two" aria-hidden="true" />
            <div className="cta-content">
              <p className="eyebrow eyebrow-light">
                <Sparkles size={14} /> Your data is ready when you are
              </p>
              <h2>Ready to see your fashion sales clearly?</h2>
              <p>
                Open the dashboard with demo data, or upload your own sales export and get fresh insights, stock
                guidance and a forecast in seconds.
              </p>
              <div className="cta-actions">
                <Link to="/dashboard" className="btn btn-white btn-lg">
                  Open dashboard <ArrowRight size={17} />
                </Link>
                <Link to="/upload" className="btn btn-outline-light btn-lg">
                  <UploadCloud size={17} /> Upload your data
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-footer-inner">
          <div className="footer-brand">
            <Logo size={38} />
            <p>
              Smart fashion sales analytics for boutique owners, merchandisers and growing fashion brands. Upload once
              — understand everything.
            </p>
          </div>
          <div className="footer-col">
            <strong>Workspace</strong>
            <Link to="/dashboard">Dashboard</Link>
            <Link to="/upload">Upload Data</Link>
            <Link to="/products">Product Analytics</Link>
            <Link to="/forecast">Sales Forecast</Link>
          </div>
          <div className="footer-col">
            <strong>Built with</strong>
            <span>React + Chart.js</span>
            <span>Flask + Pandas</span>
            <span>SQLite database</span>
            <span>OpenPyXL exports</span>
          </div>
          <div className="footer-col">
            <strong>Good to know</strong>
            <span>Demo dataset included</span>
            <span>No login required</span>
            <span>Reports include active filters</span>
            <span>Forecasts are planning guides</span>
          </div>
        </div>
        <div className="landing-footer-bottom">
          <span>© {new Date().getFullYear()} FashionPulse — Smart Fashion Sales Analytics.</span>
          <Link to="/">Back to top ↑</Link>
        </div>
      </footer>
    </div>
  );
}
