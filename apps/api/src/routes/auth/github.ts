/**
 * GitHub OAuth authentication routes.
 *
 * Routes:
 *   GET  /api/auth/github/login    — Redirect user to GitHub OAuth
 *   GET  /api/auth/github/callback — Handle OAuth callback (code → token → JWT)
 *   POST /api/auth/logout          — Clear auth cookie
 *   GET  /api/auth/me              — Return current authenticated user
 */

import type { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import { config } from '../../lib/config.js';
import { db } from '../../db/index.js';
import { users } from '../../db/schema.js';
import { signJwt } from '../../lib/crypto.js';
import { exchangeOAuthCode, buildOAuthUrl, getGitHubUser } from '../../lib/github.js';
import { AuthenticationError } from '../../lib/errors.js';
import { eq } from 'drizzle-orm';
import { logger } from '../../lib/logger.js';

// Session TTL for the OAuth state nonce (10 min)
const STATE_TTL_MS = 10 * 60 * 1000;

// In-memory OAuth state store (single-process; swap for Redis in production)
const oauthStateStore = new Map<string, { createdAt: number }>();

function generateState(): string {
  const state = crypto.randomBytes(32).toString('hex');
  oauthStateStore.set(state, { createdAt: Date.now() });
  // Expire old states
  for (const [key, val] of oauthStateStore) {
    if (Date.now() - val.createdAt > STATE_TTL_MS) oauthStateStore.delete(key);
  }
  return state;
}

function consumeState(state: string): boolean {
  const entry = oauthStateStore.get(state);
  if (!entry) return false;
  oauthStateStore.delete(state);
  return Date.now() - entry.createdAt < STATE_TTL_MS;
}

export default async function authRoutes(fastify: FastifyInstance) {
  // ─── Login ───────────────────────────────────────────────────────

  fastify.get('/api/auth/github/login', async (_request, reply) => {
    const state = generateState();
    const url = buildOAuthUrl(state);

    return reply.redirect(url);
  });

  // ─── Callback ────────────────────────────────────────────────────

  fastify.get('/api/auth/github/callback', async (request, reply) => {
    const { code, state } = request.query as { code?: string; state?: string };

    if (!code || !state) {
      throw new AuthenticationError('Missing code or state parameter');
    }

    if (!consumeState(state)) {
      throw new AuthenticationError('Invalid or expired state parameter. Please try again.');
    }

    // Exchange code for GitHub access token
    const githubToken = await exchangeOAuthCode(code);
    if (!githubToken) {
      throw new AuthenticationError('Failed to exchange OAuth code. Please try again.');
    }

    // Fetch GitHub user info
    const ghUser = await getGitHubUser(githubToken);

    // Upsert user in database
    const [user] = await db
      .insert(users)
      .values({
        githubId: ghUser.githubId,
        username: ghUser.username,
        email: ghUser.email,
        avatarUrl: ghUser.avatarUrl,
        displayName: ghUser.displayName,
        githubToken: githubToken, // stored for API calls (encrypted at rest)
      })
      .onConflictDoUpdate({
        target: users.githubId,
        set: {
          username: ghUser.username,
          email: ghUser.email,
          avatarUrl: ghUser.avatarUrl,
          displayName: ghUser.displayName,
          githubToken: githubToken,
          updatedAt: new Date(),
        },
      })
      .returning();

    // Sign JWT
    const token = signJwt({
      userId: user.id,
      githubId: user.githubId,
      username: user.username,
    });

    // Set HTTP-only cookie
    const maxAge = parseDuration(config.JWT_EXPIRES_IN);

    reply.setCookie('flows_token', token, {
      path: '/',
      httpOnly: true,
      secure: config.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge,
    });

    logger.info({ userId: user.id, username: user.username }, 'User authenticated via GitHub OAuth');

    // Redirect to frontend
    const frontendUrl = config.NODE_ENV === 'development'
      ? `http://localhost:${config.WEB_PORT}`
      : `https://${config.DOMAIN}`;

    return reply.redirect(frontendUrl);
  });

  // ─── Logout ──────────────────────────────────────────────────────

  fastify.post('/api/auth/logout', async (_request, reply) => {
    reply.clearCookie('flows_token', { path: '/' });
    return { success: true, message: 'Logged out successfully' };
  });

  // ─── Me (current user) ───────────────────────────────────────────

  fastify.get('/api/auth/me', async (request, reply) => {
    await request.authenticate();

    const [user] = await db
      .select({
        id: users.id,
        githubId: users.githubId,
        username: users.username,
        email: users.email,
        avatarUrl: users.avatarUrl,
        displayName: users.displayName,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.id, request.user.userId))
      .limit(1);

    if (!user) {
      reply.clearCookie('flows_token', { path: '/' });
      throw new AuthenticationError('User not found');
    }

    return user;
  });
}

/**
 * Parse a duration string like "24h" or "7d" into seconds.
 */
function parseDuration(duration: string): number {
  const match = duration.match(/^(\d+)([smhd])$/);
  if (!match) return 86400; // default 24h
  const value = parseInt(match[1], 10);
  const unit = match[2];
  const multipliers: Record<string, number> = {
    s: 1,
    m: 60,
    h: 3600,
    d: 86400,
  };
  return value * (multipliers[unit] ?? 3600);
}
