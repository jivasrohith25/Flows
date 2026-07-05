/**
 * App detail page — shows app info, deployment history, build logs, and env vars.
 */

import { useEffect, useState, useRef } from 'react';
import { useParams, Link } from '@tanstack/react-router';
import { ArrowLeft, Terminal, ExternalLink } from 'lucide-react';
import { appsApi, type AppResponse, type DeploymentResponse } from '../lib/api.js';

const WS_BASE = `ws://${window.location.host}`;

export function AppDetailPage() {
  const { id } = useParams({ from: '/apps/$id' });
  const [app, setApp] = useState<(AppResponse & { deployments: DeploymentResponse[] }) | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedDeploy, setSelectedDeploy] = useState<DeploymentResponse | null>(null);
  const [logs, setLogs] = useState<{ lineNumber: number; content: string; stream: string }[]>([]);
  const [wsConnected, setWsConnected] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const logEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    appsApi.get(id)
      .then(setApp)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load app'))
      .finally(() => setLoading(false));
  }, [id]);

  // Auto-scroll logs
  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  // Connect to WebSocket for build logs when a deployment is selected
  useEffect(() => {
    if (!selectedDeploy) return;

    const ws = new WebSocket(`${WS_BASE}/ws/logs/${selectedDeploy.id}`);
    wsRef.current = ws;

    ws.onopen = () => setWsConnected(true);
    ws.onclose = () => setWsConnected(false);

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'replay') {
          setLogs(msg.logs ?? []);
        } else if (msg.type === 'log') {
          setLogs((prev) => [...prev, {
            lineNumber: msg.lineNumber,
            content: msg.content,
            stream: msg.stream,
          }]);
        }
      } catch {
        // ignore parse errors
      }
    };

    ws.onerror = () => {
      // Fallback: fetch logs via REST
      fetchLogs(selectedDeploy.id);
    };

    return () => {
      ws.close();
      wsRef.current = null;
      setWsConnected(false);
      setLogs([]);
    };
  }, [selectedDeploy?.id]);

  const fetchLogs = async (deploymentId: string) => {
    try {
      const res = await fetch(`/api/deployments/${deploymentId}`, { credentials: 'include' });
      const data = await res.json();
      setLogs(data.logs ?? []);
    } catch {
      // ignore
    }
  };

  if (loading) {
    return (
      <div className="page">
        <div className="skeleton" style={{ width: 200, height: 24, marginBottom: 16 }} />
        <div className="skeleton" style={{ width: '100%', height: 200 }} />
      </div>
    );
  }

  if (error || !app) {
    return (
      <div className="page">
        <Link to="/apps" className="btn btn--ghost" style={{ marginBottom: 'var(--space-4)' }}>
          <ArrowLeft size={16} /> Back to Apps
        </Link>
        <div className="empty-state glass-card" style={{ color: 'var(--error)' }}>
          <p>{error ?? 'App not found'}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="page animate-fade-in">
      <Link to="/apps" className="btn btn--ghost" style={{ marginBottom: 'var(--space-4)' }}>
        <ArrowLeft size={16} /> Back to Apps
      </Link>

      {/* App Header */}
      <div className="app-detail__header glass-card">
        <div className="app-detail__info">
          <h1 className="page__title" style={{ marginBottom: 0 }}>{app.name}</h1>
          <div className="app-detail__meta">
            <span className={`status-badge status-badge--${app.status}`}>{app.status}</span>
            <span className="mono">{app.repoFullName}</span>
            <span className="mono">{app.branch}</span>
            <a
              href={`https://github.com/${app.repoFullName}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn--ghost btn--sm"
            >
              <ExternalLink size={14} /> Open Repo
            </a>
          </div>
        </div>
      </div>

      {/* Deployments */}
      <h2 style={{ margin: 'var(--space-6) 0 var(--space-3)' }}>Deployments</h2>
      <div className="app-detail__deployments">
        {app.deployments.length === 0 ? (
          <div className="glass-card" style={{ padding: 'var(--space-6)', textAlign: 'center', color: 'var(--text-muted)' }}>
            No deployments yet. Push to your GitHub repo to trigger a build.
          </div>
        ) : (
          <div className="deploy-list">
            {app.deployments.map((dep) => (
              <button
                key={dep.id}
                className={`deploy-item glass-card ${selectedDeploy?.id === dep.id ? 'deploy-item--active' : ''}`}
                onClick={() => setSelectedDeploy(dep)}
              >
                <div className="deploy-item__header">
                  <span className={`status-badge status-badge--${dep.status}`}>{dep.status}</span>
                  <span className="mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)' }}>
                    {dep.commitSha?.slice(0, 7)}
                  </span>
                </div>
                <p className="deploy-item__message">{dep.commitMessage ?? 'No message'}</p>
                <div className="deploy-item__meta">
                  <span>{new Date(dep.createdAt).toLocaleString()}</span>
                  {dep.buildDurationMs && <span>Build: {(dep.buildDurationMs / 1000).toFixed(1)}s</span>}
                  {dep.deployDurationMs && <span>Deploy: {(dep.deployDurationMs / 1000).toFixed(1)}s</span>}
                </div>
                {dep.errorMessage && (
                  <p className="deploy-item__error">{dep.errorMessage}</p>
                )}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Build Logs */}
      {selectedDeploy && (
        <div className="build-logs-section">
          <div className="build-logs__header">
            <h3>
              <Terminal size={16} />
              Build Logs — {selectedDeploy.commitSha?.slice(0, 7)}
            </h3>
            <span className={`ws-indicator ${wsConnected ? 'ws-connected' : ''}`}>
              {wsConnected ? '● Live' : '○ Offline'}
            </span>
          </div>
          <div className="build-logs glass-card">
            {logs.length === 0 ? (
              <div className="build-logs__empty">Waiting for logs...</div>
            ) : (
              logs.map((line) => (
                <div
                  key={line.lineNumber}
                  className={`build-log-line ${line.stream === 'stderr' ? 'build-log-line--error' : ''}`}
                >
                  <span className="build-log-line__num">{line.lineNumber}</span>
                  <span className="build-log-line__content">{line.content}</span>
                </div>
              ))
            )}
            <div ref={logEndRef} />
          </div>
        </div>
      )}
    </div>
  );
}
