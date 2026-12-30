import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  ArrowRight,
  ChevronRight,
  Database,
  Home,
  LayoutDashboard,
  Menu,
  Shirt,
  TrendingUp,
  UploadCloud,
  X,
} from 'lucide-react';
import Logo from './Logo.jsx';
import { useApp } from '../context/AppContext.jsx';
import { fmtDate, fmtNumber } from '../lib/format.js';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/upload', label: 'Upload Data', icon: UploadCloud },
  { to: '/products', label: 'Product Analytics', icon: Shirt },
  { to: '/forecast', label: 'Sales Forecast', icon: TrendingUp },
];

export default function AppLayout() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const { active } = useApp();

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [open]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const current = NAV_ITEMS.find((item) => location.pathname.startsWith(item.to));
  const pageLabel = current ? current.label : 'Workspace';
  const close = () => setOpen(false);

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>

      <aside className={`sidebar ${open ? 'is-open' : ''}`} aria-label="Sidebar navigation">
        <div className="sidebar-head">
          <Link to="/" className="sidebar-brand" onClick={close} aria-label="FashionPulse home">
            <Logo size={40} />
          </Link>
          <button type="button" className="icon-btn sidebar-close" onClick={close} aria-label="Close navigation">
            <X size={19} />
          </button>
        </div>

        <nav className="side-nav">
          <p className="side-label">Workspace</p>
          <NavLink
            to="/"
            end
            onClick={close}
            className={({ isActive }) => `side-link ${isActive ? 'is-active' : ''}`}
          >
            <span className="side-link-icon">
              <Home size={18} />
            </span>
            <span className="side-link-text">
              <strong>Home</strong>
              <small>Overview &amp; features</small>
            </span>
          </NavLink>

          <p className="side-label side-label-gap">Analytics</p>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={close}
                className={({ isActive }) => `side-link ${isActive ? 'is-active' : ''}`}
              >
                <span className="side-link-icon">
                  <Icon size={18} />
                </span>
                <span className="side-link-text">
                  <strong>{item.label}</strong>
                </span>
              </NavLink>
            );
          })}
        </nav>

        <div className="sidebar-foot">
          <div className="side-dataset">
            <div className="side-dataset-top">
              <span className="side-dataset-icon">
                <Database size={14} />
              </span>
              <span>Active dataset</span>
            </div>
            {active ? (
              <>
                <strong title={active.name}>{active.name}</strong>
                <span className="side-dataset-meta">
                  {fmtNumber(active.row_count)} rows · {fmtDate(active.date_min)} – {fmtDate(active.date_max)}
                </span>
              </>
            ) : (
              <span className="side-dataset-meta">No dataset loaded yet.</span>
            )}
            <Link to="/upload" className="side-dataset-link" onClick={close}>
              Manage datasets <ArrowRight size={14} />
            </Link>
          </div>
          <p className="side-credit">FashionPulse v1.0 · Flask + SQLite</p>
        </div>
      </aside>

      {open && <button type="button" className="sidebar-overlay" onClick={close} aria-label="Close navigation" />}

      <div className="app-main">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-btn topbar-menu"
              onClick={() => setOpen(true)}
              aria-label="Open navigation"
            >
              <Menu size={20} />
            </button>
            <nav className="crumbs" aria-label="Breadcrumb">
              <span>Workspace</span>
              <ChevronRight size={14} />
              <strong>{pageLabel}</strong>
            </nav>
          </div>
          <div className="topbar-right">
            {active && (
              <span className="dataset-chip" title={`Active dataset: ${active.name}`}>
                <span className="dataset-chip-dot" />
                <span className="dataset-chip-name">{active.name}</span>
              </span>
            )}
            <Link to="/upload" className="btn btn-soft btn-sm topbar-cta">
              <UploadCloud size={15} /> New upload
            </Link>
          </div>
        </header>

        <main id="main-content" className="page">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
