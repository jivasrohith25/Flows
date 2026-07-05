/**
 * GitHub API client for Flows.
 *
 * Wraps Octokit to provide:
 *   - OAuth code to token exchange
 *   - Authenticated user info
 *   - Webhook CRUD on user repos
 *
 * Every method accepts an optional `token` parameter. When omitted it
 * falls back to the GHCR-level PAT (useful only for repo-scoped reads).
 */

import { Octokit } from 'octokit';
import { config } from './config.js';
import { logger } from './logger.js';
import { ExternalServiceError } from './errors.js';

// --- OAuth ------------------------------------------------------------------

/**
 * Exchange an OAuth authorization code for an access token.
 * Returns the token string (or null if the code was bad).
 */
export async function exchangeOAuthCode(code: string): Promise<string | null> {
  const response = await fetch(
    'https://github.com/login/oauth/access_token',
    {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        client_id: config.GITHUB_CLIENT_ID,
        client_secret: config.GITHUB_CLIENT_SECRET,
        code,
      }),
    },
  );

  if (!response.ok) {
    logger.error({ status: response.status }, 'GitHub OAuth token exchange failed');
    throw new ExternalServiceError('GitHub', `OAuth token exchange returned ${response.status}`);
  }

  const body = (await response.json()) as { access_token?: string; error?: string };

  if (body.error || !body.access_token) {
    logger.warn({ error: body.error }, 'GitHub OAuth returned an error');
    return null;
  }

  return body.access_token;
}

/**
 * Build the GitHub OAuth authorize URL the user is redirected to.
 */
export function buildOAuthUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: config.GITHUB_CLIENT_ID,
    redirect_uri: config.GITHUB_CALLBACK_URL,
    scope: 'read:user user:email repo admin:repo_hook',
    state,
  });
  return `https://github.com/login/oauth/authorize?${params.toString()}`;
}

// --- User Info --------------------------------------------------------------

export interface GitHubUser {
  githubId: number;
  username: string;
  email: string | null;
  avatarUrl: string | null;
  displayName: string | null;
}

/**
 * Fetch the authenticated GitHub user profile.
 */
export async function getGitHubUser(token: string): Promise<GitHubUser> {
  const octokit = new Octokit({ auth: token });

  const { data: user } = await octokit.rest.users.getAuthenticated();

  return {
    githubId: user.id,
    username: user.login,
    email: user.email ?? null,
    avatarUrl: user.avatar_url ?? null,
    displayName: user.name ?? user.login,
  };
}

// --- Webhook Management -----------------------------------------------------

export interface WebhookResult {
  id: number;
  url: string;
}

/**
 * Create a GitHub webhook on a repository.
 * Returns the webhook ID + URL on success, null if already configured.
 */
export async function createWebhook(
  token: string,
  repoFullName: string,
  webhookUrl: string,
  webhookSecret: string,
): Promise<WebhookResult | null> {
  const octokit = new Octokit({ auth: token });
  const [owner, repo] = repoFullName.split('/') as [string, string];

  try {
    const { data } = await octokit.rest.repos.createWebhook({
      owner,
      repo,
      name: 'web',
      active: true,
      events: ['push'],
      config: {
        url: webhookUrl,
        content_type: 'json',
        secret: webhookSecret,
        insecure_ssl: '0',
      },
    });

    logger.info({ repo: repoFullName, webhookId: data.id }, 'GitHub webhook created');

    return { id: data.id, url: data.url ?? webhookUrl };
  } catch (error: unknown) {
    // 422 usually means webhook already exists for this URL
    if (isOctokitError(error) && error.status === 422) {
      logger.warn({ repo: repoFullName }, 'Webhook may already exist (422)');
      // Try to find the existing webhook
      return findExistingWebhook(octokit, owner, repo, webhookUrl);
    }
    logger.error({ err: error, repo: repoFullName }, 'Failed to create webhook');
    throw new ExternalServiceError(
      'GitHub',
      `Failed to create webhook for ${repoFullName}: ${error instanceof Error ? error.message : 'Unknown error'}`,
    );
  }
}

/**
 * Delete a GitHub webhook by ID.
 */
export async function deleteWebhook(
  token: string,
  repoFullName: string,
  webhookId: number,
): Promise<void> {
  const octokit = new Octokit({ auth: token });
  const [owner, repo] = repoFullName.split('/') as [string, string];

  try {
    await octokit.rest.repos.deleteWebhook({
      owner,
      repo,
      hook_id: webhookId,
    });
    logger.info({ repo: repoFullName, webhookId }, 'GitHub webhook deleted');
  } catch (error: unknown) {
    if (isOctokitError(error) && error.status === 404) {
      logger.warn({ repo: repoFullName, webhookId }, 'Webhook already removed');
      return;
    }
    logger.error({ err: error, repo: repoFullName, webhookId }, 'Failed to delete webhook');
    throw new ExternalServiceError(
      'GitHub',
      `Failed to delete webhook for ${repoFullName}: ${error instanceof Error ? error.message : 'Unknown error'}`,
    );
  }
}

/**
 * Update webhook URL/secret (used when the tunnel URL changes).
 */
export async function updateWebhook(
  token: string,
  repoFullName: string,
  webhookId: number,
  webhookUrl: string,
  webhookSecret: string,
): Promise<void> {
  const octokit = new Octokit({ auth: token });
  const [owner, repo] = repoFullName.split('/') as [string, string];

  try {
    await octokit.rest.repos.updateWebhook({
      owner,
      repo,
      hook_id: webhookId,
      config: {
        url: webhookUrl,
        content_type: 'json',
        secret: webhookSecret,
        insecure_ssl: '0',
      },
      events: ['push'],
      active: true,
    });
    logger.info({ repo: repoFullName, webhookId }, 'GitHub webhook updated');
  } catch (error: unknown) {
    logger.error({ err: error, repo: repoFullName, webhookId }, 'Failed to update webhook');
    throw new ExternalServiceError(
      'GitHub',
      `Failed to update webhook for ${repoFullName}: ${error instanceof Error ? error.message : 'Unknown error'}`,
    );
  }
}

// --- Helpers ----------------------------------------------------------------

async function findExistingWebhook(
  octokit: Octokit,
  owner: string,
  repo: string,
  targetUrl: string,
): Promise<WebhookResult | null> {
  try {
    const { data: hooks } = await octokit.rest.repos.listWebhooks({ owner, repo });
    const existing = hooks.find((h) => h.config?.url === targetUrl);
    if (existing) {
      return { id: existing.id, url: existing.url ?? targetUrl };
    }
    return null;
  } catch {
    return null;
  }
}

function isOctokitError(err: unknown): err is { status: number; message: string } {
  return (
    typeof err === 'object' &&
    err !== null &&
    'status' in err &&
    typeof (err as { status: unknown }).status === 'number'
  );
}
