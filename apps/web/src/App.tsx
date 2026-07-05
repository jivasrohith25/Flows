/**
 * Flows Dashboard — Root Application.
 *
 * On mount, checks for an existing auth session. If the user is
 * authenticated, renders the sidebar layout with dashboard/apps/
 * activity/settings routes. Otherwise shows the login page.
 */

import { useEffect } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createRouter,
  createRootRoute,
  createRoute,
  RouterProvider,
  Outlet,
  Link,
  useNavigate,
} from '@tanstack/react-router';
import {
  Rocket,
  LayoutDashboard,
  Box,
  Settings,
  Github,
  Activity,
  LogOut,
} from 'lucide-react';
import { useAuthStore } from './store/auth.js';
import { LoginPage } from './pages/LoginPage.js';

// ─── Query Client ──────────────────────────────────────────────────

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 2,
      refetchOnWindowFocus: false,
    },
  },
});

// ─── Auth Guard ────────────────────────────────────────────────────

function AuthGuard({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useAuthStore();
  const navigate = useNavigate();

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      // Let the router handle this through the components
    }
  }, [isAuthenticated, isLoading, navigate]);

  if (isLoading) {
    return (
      <div className="loading-screen">
        <div className="loading-spinner" />
        <p>Checking authentication...</p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <LoginPage />;
  }

  return <>{children}</>;
}

// ─── Sidebar ───────────────────────────────────────────────────────

function Sidebar() {
  const { user, logout } = useAuthStore();

  return (
    <aside className="sidebar">
      <div className="sidebar__header">
        <div className="sidebar__logo">
          <Rocket size={24} style={{ color: 'var(--accent-blue)' }} />
          <span className="sidebar__title">Flows</span>
        </div>
        <span className="sidebar__version">v0.1.0</span>
      </div>

      <nav className="sidebar__nav">
        <Link
          to="/"
          className="sidebar__link"
          activeProps={{ className: 'sidebar__link sidebar__link--active' }}
          activeOptions={{ exact: true }}
        >
          <LayoutDashboard size={18} />
          <span>Dashboard</span>
        </Link>
        <Link
          to="/apps"
          className="sidebar__link"
          activeProps={{ className: 'sidebar__link sidebar__link--active' }}
        >
          <Box size={18} />
          <span>Apps</span>
        </Link>
        <Link
          to="/activity"
          className="sidebar__link"
          activeProps={{ className: 'sidebar__link sidebar__link--active' }}
        >
          <Activity size={18} />
          <span>Activity</span>
        </Link>
        <Link
          to="/settings"
          className="sidebar__link"
          activeProps={{ className: 'sidebar__link sidebar__link--active' }}
        >
          <Settings size={18} />
          <span>Settings</span>
        </Link>
      </nav>

      <div className="sidebar__footer">
        {user && (
          <div className="sidebar__user">
            <img
              src={user.avatarUrl ?? `https://avatars.githubusercontent.com/u/${user.githubId}`}
              alt={user.username}
              className="sidebar__avatar"
            />
            <div className="sidebar__user-info">
              <span className="sidebar__user-name">{user.displayName ?? user.username}</span>
              <span className="sidebar__user-username">@{user.username}</span>
            </div>
          </div>
        )}
        <button className="sidebar__link sidebar__logout" onClick={() => logout()}>
          <LogOut size={18} />
          <span>Sign Out</span>
        </button>
      </div>
    </aside>
  );
}

// ─── Root Layout ───────────────────────────────────────────────────

function RootLayout() {
  return (
    <AuthGuard>
      <div style={{ display: 'flex', minHeight: '100vh' }}>
        <Sidebar />
        <main className="main-content">
          <Outlet />
        </main>
      </div>
    </AuthGuard>
  );
}

// ─── Pages ─────────────────────────────────────────────────────────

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
            <span className="stat-card__value">--</span>
            <span className="stat-card__label">Avg Build Time</span>
          </div>
        </div>
        <div className="stat-card glass-card">
          <div className="stat-card__icon" style={{ background: 'var(--accent-cyan-muted)' }}>
            <LayoutDashboard size={20} style={{ color: 'var(--accent-cyan)' }} />
          </div>
          <div className="stat-card__content">
            <span className="stat-card__value">--</span>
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
  const { user, logout } = useAuthStore();

  return (
    <div className="page animate-fade-in">
      <div className="page__header">
        <h1 className="page__title">Settings</h1>
        <p className="page__subtitle">Account and platform configuration</p>
      </div>

      <div className="settings-section glass-card">
        <h3 style={{ marginBottom: 'var(--space-4)' }}>GitHub Connection</h3>
        {user ? (
          <div className="settings-user">
            <img
              src={user.avatarUrl ?? `https://avatars.githubusercontent.com/u/${user.githubId}`}
              alt={user.username}
              className="settings-user__avatar"
            />
            <div className="settings-user__info">
              <strong>{user.displayName}</strong>
              <span style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-sm)' }}>
                @{user.username} &middot; {user.email ?? 'no public email'}
              </span>
            </div>
            <button className="btn btn--ghost btn--sm" onClick={() => logout()}>
              Disconnect
            </button>
          </div>
        ) : (
          <a href="/api/auth/github/login" className="btn btn--secondary">
            <Github size={16} />
            Connect GitHub Account
          </a>
        )}
      </div>
    </div>
  );
}

// ─── Router Setup ──────────────────────────────────────────────────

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

// ─── App Component ─────────────────────────────────────────────────

export function App() {
  const checkSession = useAuthStore((s) => s.checkSession);

  useEffect(() => {
    checkSession();
  }, [checkSession]);

  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
