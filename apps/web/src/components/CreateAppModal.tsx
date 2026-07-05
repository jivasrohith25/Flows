/**
 * Create App Modal — form to create a new app from a GitHub repo.
 */

import { useState } from 'react';
import { X } from 'lucide-react';
import { appsApi } from '../lib/api.js';

interface Props {
  onClose: () => void;
  onCreated: () => void;
}

export function CreateAppModal({ onClose, onCreated }: Props) {
  const [name, setName] = useState('');
  const [repoFullName, setRepoFullName] = useState('');
  const [branch, setBranch] = useState('main');
  const [subdomain, setSubdomain] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !repoFullName.trim() || !subdomain.trim()) {
      setError('All fields are required');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      await appsApi.create({
        name: name.trim(),
        repoFullName: repoFullName.trim(),
        branch: branch.trim() || 'main',
        subdomain: subdomain.trim(),
      });
      onCreated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create app');
    } finally {
      setSubmitting(false);
    }
  };

  // Auto-derive subdomain from name
  const handleNameChange = (val: string) => {
    setName(val);
    if (!subdomain || subdomain === name.toLowerCase().replace(/[^a-z0-9-]/g, '-')) {
      setSubdomain(val.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/^-+|-+$/g, '').slice(0, 63));
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal glass-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal__header">
          <h2 className="modal__title">Create New App</h2>
          <button className="btn btn--ghost btn--sm" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal__body">
          {error && (
            <div className="form-error">
              {error}
            </div>
          )}

          <div className="form-group">
            <label className="form-label">App Name</label>
            <input
              className="input"
              type="text"
              placeholder="my-express-api"
              value={name}
              onChange={(e) => handleNameChange(e.target.value)}
              required
              pattern="[a-z0-9-]+"
              title="Lowercase letters, numbers, and hyphens only"
            />
            <span className="form-hint">Lowercase letters, numbers, and hyphens</span>
          </div>

          <div className="form-group">
            <label className="form-label">GitHub Repository</label>
            <input
              className="input"
              type="text"
              placeholder="user/repo-name"
              value={repoFullName}
              onChange={(e) => setRepoFullName(e.target.value)}
              required
              pattern="[\w.-]+/[\w.-]+"
              title="Format: owner/repo"
            />
            <span className="form-hint">Format: owner/repo-name</span>
          </div>

          <div className="form-group">
            <label className="form-label">Branch</label>
            <input
              className="input"
              type="text"
              placeholder="main"
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Subdomain</label>
            <input
              className="input"
              type="text"
              placeholder="api"
              value={subdomain}
              onChange={(e) => setSubdomain(e.target.value)}
              required
              pattern="[a-z0-9]([a-z0-9-]*[a-z0-9])?"
              title="Lowercase letters, numbers, and hyphens (no leading/trailing hyphen)"
            />
            <span className="form-hint">Your app will be available at: {subdomain || '...'}.flows.local</span>
          </div>

          <div className="modal__actions">
            <button type="button" className="btn btn--ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn--primary" disabled={submitting}>
              {submitting ? 'Creating...' : 'Create App'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
