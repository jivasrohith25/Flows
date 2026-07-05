/**
 * Apps list page — shows all user apps with create/delete actions.
 */

import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { Box, Plus, Trash2, ExternalLink } from 'lucide-react';
import { appsApi, type AppResponse } from '../lib/api.js';
import { CreateAppModal } from '../components/CreateAppModal.js';

export function AppsPage() {
  const navigate = useNavigate();
  const [apps, setApps] = useState<AppResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const fetchApps = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await appsApi.list({ limit: 100 });
      setApps(res.data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load apps');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchApps();
  }, [fetchApps]);

  const handleDelete = async (id: string, name: string) => {
    if (!window.confirm(`Delete "${name}"? This will remove the app and its deployments.`)) return;
    try {
      await appsApi.delete(id);
      setApps((prev) => prev.filter((a) => a.id !== id));
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to delete app');
    }
  };

  const handleCreated = () => {
    setShowCreate(false);
    fetchApps();
  };

  return (
    <div className="page animate-fade-in">
      <div className="page__header">
        <div>
          <h1 className="page__title">Apps</h1>
          <p className="page__subtitle">Manage your deployed applications</p>
        </div>
        <button className="btn btn--primary" onClick={() => setShowCreate(true)}>
          <Plus size={16} />
          New App
        </button>
      </div>

      {error && (
        <div className="empty-state glass-card" style={{ color: 'var(--error)', marginBottom: 'var(--space-4)' }}>
          <p>{error}</p>
          <button className="btn btn--ghost" onClick={fetchApps}>Retry</button>
        </div>
      )}

      {loading && !error && (
        <div className="empty-state glass-card">
          <div className="loading-spinner" />
          <p style={{ marginTop: 'var(--space-4)' }}>Loading apps...</p>
        </div>
      )}

      {!loading && !error && apps.length === 0 && (
        <div className="empty-state glass-card">
          <Box size={48} style={{ color: 'var(--text-muted)', marginBottom: 'var(--space-4)' }} />
          <h3 style={{ color: 'var(--text-secondary)' }}>No apps created</h3>
          <p style={{ color: 'var(--text-muted)', marginBottom: 'var(--space-6)' }}>
            Click "New App" to connect a GitHub repo and deploy your first application
          </p>
          <button className="btn btn--primary btn--lg" onClick={() => setShowCreate(true)}>
            <Plus size={18} />
            Create Your First App
          </button>
        </div>
      )}

      {!loading && !error && apps.length > 0 && (
        <div className="apps-table glass-card">
          <div className="apps-table__header">
            <span>Name</span>
            <span>Repository</span>
            <span>Branch</span>
            <span>Subdomain</span>
            <span>Status</span>
            <span>Actions</span>
          </div>
          {apps.map((app) => (
            <div key={app.id} className="apps-table__row">
              <span
                onClick={() => navigate({ to: '/apps/$id', params: { id: app.id } })}
                className="apps-table__name"
                style={{ cursor: 'pointer' }}
              >
                {app.name}
              </span>
              <span className="apps-table__repo mono">
                <a
                  href={`https://github.com/${app.repoFullName}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="apps-table__repo-link"
                >
                  {app.repoFullName}
                  <ExternalLink size={12} style={{ marginLeft: 4 }} />
                </a>
              </span>
              <span className="mono">{app.branch}</span>
              <span className="mono">{app.subdomain}.flows.local</span>
              <span>
                <span className={`status-badge status-badge--${app.status}`}>
                  {app.status}
                </span>
              </span>
              <span>
                <button
                  className="btn btn--ghost btn--sm"
                  onClick={() => handleDelete(app.id, app.name)}
                  title="Delete app"
                >
                  <Trash2 size={14} style={{ color: 'var(--error)' }} />
                </button>
              </span>
            </div>
          ))}
        </div>
      )}

      {showCreate && (
        <CreateAppModal
          onClose={() => setShowCreate(false)}
          onCreated={handleCreated}
        />
      )}
    </div>
  );
}
