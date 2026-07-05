/**
 * Dashboard page — shows real app stats from the API.
 */

import { useEffect, useState } from 'react';
import { useNavigate, Link } from '@tanstack/react-router';
import { Rocket, LayoutDashboard, Box, Activity } from 'lucide-react';
import { appsApi, type AppResponse } from '../lib/api.js';

export function DashboardPage() {
  const navigate = useNavigate();
  const [apps, setApps] = useState<AppResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    appsApi.list({ limit: 100 })
      .then((res) => setApps(res.data))
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load'))
      .finally(() => setLoading(false));
  }, []);

  const liveDeployments = apps.filter(
    (a) => (a as unknown as { lastDeployment?: { status: string } }).lastDeployment?.status === 'live'
  ).length;

  if (loading) {
    return (
      <div className="page">
        <div className="page__header">
          <h1 className="page__title">Dashboard</h1>
          <p className="page__subtitle">Overview of your deployments and infrastructure</p>
        </div>
        <div className="stats-grid">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="stat-card glass-card">
              <div className="skeleton" style={{ width: 44, height: 44, borderRadius: 'var(--radius-lg)' }} />
              <div style={{ flex: 1 }}>
                <div className="skeleton" style={{ width: '60%', height: 24, marginBottom: 4 }} />
                <div className="skeleton" style={{ width: '40%', height: 14 }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="page">
        <div className="empty-state glass-card" style={{ color: 'var(--error)' }}>
          <p>Failed to load dashboard: {error}</p>
          <button className="btn btn--primary" onClick={() => window.location.reload()}>Retry</button>
        </div>
      </div>
    );
  }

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
            <span className="stat-card__value">{apps.length}</span>
            <span className="stat-card__label">Total Apps</span>
          </div>
        </div>
        <div className="stat-card glass-card">
          <div className="stat-card__icon" style={{ background: 'var(--success-muted)' }}>
            <Activity size={20} style={{ color: 'var(--success)' }} />
          </div>
          <div className="stat-card__content">
            <span className="stat-card__value">{liveDeployments}</span>
            <span className="stat-card__label">Active Deploys</span>
          </div>
        </div>
        <div className="stat-card glass-card">
          <div className="stat-card__icon" style={{ background: 'var(--accent-purple-muted)' }}>
            <Rocket size={20} style={{ color: 'var(--accent-purple)' }} />
          </div>
          <div className="stat-card__content">
            <span className="stat-card__value">{apps.length > 0 ? apps.length : '--'}</span>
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

      {apps.length === 0 ? (
        <div className="empty-state glass-card">
          <Rocket size={48} style={{ color: 'var(--text-muted)', marginBottom: 'var(--space-4)' }} />
          <h3 style={{ color: 'var(--text-secondary)', marginBottom: 'var(--space-2)' }}>No apps yet</h3>
          <p style={{ color: 'var(--text-muted)', marginBottom: 'var(--space-6)' }}>
            Connect a GitHub repository to deploy your first app
          </p>
          <Link to="/apps" className="btn btn--primary btn--lg">
            <Box size={18} />
            Create Your First App
          </Link>
        </div>
      ) : (
        <div className="dashboard-apps">
          <h2 className="dashboard-apps__title">Recent Apps</h2>
          <div className="apps-table">
            <div className="apps-table__header">
              <span>Name</span>
              <span>Repository</span>
              <span>Status</span>
              <span>Last Deploy</span>
            </div>
            {apps.slice(0, 5).map((app) => (
              <div
                key={app.id}
                onClick={() => navigate({ to: '/apps/$id', params: { id: app.id } })}
                className="apps-table__row glass-card"
                style={{ cursor: 'pointer' }}
              >
                <span className="apps-table__name">{app.name}</span>
                <span className="apps-table__repo mono">{app.repoFullName}</span>
                <span>
                  <span className={`status-badge status-badge--${app.status}`}>
                    {app.status}
                  </span>
                </span>
                <span className="apps-table__date">
                  {new Date(app.updatedAt).toLocaleDateString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
