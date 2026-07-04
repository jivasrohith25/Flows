import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createRouter,
  createRootRoute,
  createRoute,
  RouterProvider,
  Outlet,
  Link,
} from '@tanstack/react-router';
import {
  Rocket,
  LayoutDashboard,
  Box,
  Settings,
  Github,
  Activity,
} from 'lucide-react';

// ─── Query Client ───────────────────────────────────────────────
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 2,
      refetchOnWindowFocus: false,
    },
  },
});

// ─── Root Layout ────────────────────────────────────────────────
function RootLayout() {
  return (
    <div style={{ display: 'flex', minHeight: '100vh' }}>
      {/* Sidebar */}
      <aside className="sidebar">
        <div className="sidebar__header">
          <div className="sidebar__logo">
            <Rocket size={24} style={{ color: 'var(--accent-blue)' }} />
            <span className="sidebar__title">Flows</span>
          </div>
          <span className="sidebar__version">v0.1.0</span>
        </div>

        <nav className="sidebar__nav">
          <Link to="/" className="sidebar__link" activeProps={{ className: 'sidebar__link sidebar__link--active' }}>
            <LayoutDashboard size={18} />
            <span>Dashboard</span>
          </Link>
          <Link to="/apps" className="sidebar__link" activeProps={{ className: 'sidebar__link sidebar__link--active' }}>
            <Box size={18} />
            <span>Apps</span>
          </Link>
          <Link to="/activity" className="sidebar__link" activeProps={{ className: 'sidebar__link sidebar__link--active' }}>
            <Activity size={18} />
            <span>Activity</span>
          </Link>
          <Link to="/settings" className="sidebar__link" activeProps={{ className: 'sidebar__link sidebar__link--active' }}>
            <Settings size={18} />
            <span>Settings</span>
          </Link>
        </nav>

        <div className="sidebar__footer">
          <a
            href="https://github.com/jivasrohith25/Flows"
            target="_blank"
            rel="noopener noreferrer"
            className="sidebar__link"
          >
            <Github size={18} />
            <span>GitHub</span>
          </a>
        </div>
      </aside>

      {/* Main content */}
      <main className="main-content">
        <Outlet />
      </main>
    </div>
  );
}

// ─── Placeholder Pages ──────────────────────────────────────────
function DashboardPage() {
  return (
    <div className="page animate-fade-in">
      <div className="page__header">
        <h1 className="page__title">Dashboard</h1>
        <p className="page__subtitle">Overview of your deployments and infrastructure</p>
      </div>

      <div className="stats-grid">
        <div className="stat-card glass-card">
          <div className="stat-card__icon" style={{ background: 'var(--accent-blue-muted)' }}>
            <Box size={20} style={{ color: 'var(--accent-blue)' }} />
          </div>
          <div className="stat-card__content">
            <span className="stat-card__value">0</span>
            <span className="stat-card__label">Total Apps</span>
          </div>
        </div>
        <div className="stat-card glass-card">
          <div className="stat-card__icon" style={{ background: 'var(--success-muted)' }}>
            <Activity size={20} style={{ color: 'var(--success)' }} />
          </div>
          <div className="stat-card__content">
            <span className="stat-card__value">0</span>
            <span className="stat-card__label">Active Deploys</span>
          </div>
        </div>
        <div className="stat-card glass-card">
          <div className="stat-card__icon" style={{ background: 'var(--accent-purple-muted)' }}>
            <Rocket size={20} style={{ color: 'var(--accent-purple)' }} />
          </div>
          <div className="stat-card__content">
            <span className="stat-card__value">—</span>
            <span className="stat-card__label">Avg Build Time</span>
          </div>
        </div>
        <div className="stat-card glass-card">
          <div className="stat-card__icon" style={{ background: 'var(--accent-cyan-muted)' }}>
            <LayoutDashboard size={20} style={{ color: 'var(--accent-cyan)' }} />
          </div>
          <div className="stat-card__content">
            <span className="stat-card__value">—</span>
            <span className="stat-card__label">Success Rate</span>
          </div>
        </div>
      </div>

      <div className="empty-state glass-card">
        <Rocket size={48} style={{ color: 'var(--text-muted)', marginBottom: 'var(--space-4)' }} />
        <h3 style={{ color: 'var(--text-secondary)', marginBottom: 'var(--space-2)' }}>
          No apps yet
        </h3>
        <p style={{ color: 'var(--text-muted)', marginBottom: 'var(--space-6)' }}>
          Connect a GitHub repository to deploy your first app
        </p>
        <Link to="/apps" className="btn btn--primary btn--lg">
          <Box size={18} />
          Create Your First App
        </Link>
      </div>
    </div>
  );
}

function AppsPage() {
  return (
    <div className="page animate-fade-in">
      <div className="page__header">
        <div>
          <h1 className="page__title">Apps</h1>
          <p className="page__subtitle">Manage your deployed applications</p>
        </div>
        <button className="btn btn--primary">
          <Box size={16} />
          New App
        </button>
      </div>
      <div className="empty-state glass-card">
        <Box size={48} style={{ color: 'var(--text-muted)', marginBottom: 'var(--space-4)' }} />
        <h3 style={{ color: 'var(--text-secondary)' }}>No apps created</h3>
        <p style={{ color: 'var(--text-muted)' }}>Click "New App" to connect a GitHub repo</p>
      </div>
    </div>
  );
}

function ActivityPage() {
  return (
    <div className="page animate-fade-in">
      <div className="page__header">
        <h1 className="page__title">Activity</h1>
        <p className="page__subtitle">Recent deployments and audit trail</p>
      </div>
      <div className="empty-state glass-card">
        <Activity size={48} style={{ color: 'var(--text-muted)', marginBottom: 'var(--space-4)' }} />
        <h3 style={{ color: 'var(--text-secondary)' }}>No activity yet</h3>
        <p style={{ color: 'var(--text-muted)' }}>Deploy an app to see activity here</p>
      </div>
    </div>
  );
}

function SettingsPage() {
  return (
    <div className="page animate-fade-in">
      <div className="page__header">
        <h1 className="page__title">Settings</h1>
        <p className="page__subtitle">Account and platform configuration</p>
      </div>
      <div className="settings-section glass-card">
        <h3 style={{ marginBottom: 'var(--space-4)' }}>GitHub Connection</h3>
        <button className="btn btn--secondary">
          <Github size={16} />
          Connect GitHub Account
        </button>
      </div>
    </div>
  );
}

// ─── Router Setup ───────────────────────────────────────────────
const rootRoute = createRootRoute({
  component: RootLayout,
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: DashboardPage,
});

const appsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/apps',
  component: AppsPage,
});

const activityRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/activity',
  component: ActivityPage,
});

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/settings',
  component: SettingsPage,
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  appsRoute,
  activityRoute,
  settingsRoute,
]);

const router = createRouter({ routeTree });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

// ─── App Component ──────────────────────────────────────────────
export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
