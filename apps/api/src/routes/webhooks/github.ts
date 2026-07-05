/**
 * GitHub webhook receiver.
 *
 * Receives push events from GitHub, verifies HMAC-SHA256 signatures,
 * creates a deployment record, and enqueues a BullMQ build job.
 *
 * Endpoint: POST /api/webhooks/github
 *
 * Headers:
 *   X-GitHub-Event     — "push", "ping", etc.
 *   X-Hub-Signature-256 — HMAC-SHA256 signature
 *   X-GitHub-Delivery   — unique delivery ID (for idempotency)
 */

import type { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import { db } from '../../db/index.js';
import { apps, deployments, users } from '../../db/schema.js';
import { eq } from 'drizzle-orm';
import { buildQueue } from '../../lib/queue.js';
import { logger } from '../../lib/logger.js';
import { WebhookVerificationError } from '../../lib/errors.js';

// Allow larger payload for webhook bodies
const RAW_BODY_LIMIT = 5 * 1024 * 1024; // 5MB

export default async function webhookRoutes(fastify: FastifyInstance) {
  // Add a content type parser for raw JSON bodies so we can verify HMAC
  // on the raw payload before Fastify parses it.
  fastify.addContentTypeParser(
    'application/json',
    { parseAs: 'buffer', bodyLimit: RAW_BODY_LIMIT },
    function (_req, body: Buffer, _done) {
      // We parse manually in the handler after verification
      return body;
    },
  );

  // ─── POST /api/webhooks/github ─────────────────────────────────

  fastify.post('/api/webhooks/github', async (request, reply) => {
    const rawBody = request.body as Buffer;
    const event = request.headers['x-github-event'] as string | undefined;
    const signature = request.headers['x-hub-signature-256'] as string | undefined;
    const deliveryId = request.headers['x-github-delivery'] as string | undefined;

    if (!rawBody || rawBody.length === 0) {
      logger.warn('Webhook received with empty body');
      return reply.status(400).send({ error: 'Empty body' });
    }

    // Handle GitHub ping event (sent when webhook is first configured)
    if (event === 'ping') {
      logger.info({ deliveryId }, 'GitHub webhook ping received');
      return reply.status(200).send({
        status: 'ok',
        message: 'Webhook configured successfully',
      });
    }

    // We only handle push events
    if (event !== 'push') {
      logger.info({ event, deliveryId }, 'Ignoring non-push webhook event');
      return reply.status(200).send({ status: 'ignored', event });
    }

    if (!signature) {
      throw new WebhookVerificationError('Missing X-Hub-Signature-256 header');
    }

    // Parse the payload
    const payload = JSON.parse(rawBody.toString('utf8')) as GitHubPushPayload;

    const repoFullName = payload.repository?.full_name;
    if (!repoFullName) {
      logger.warn({ deliveryId }, 'Webhook payload missing repository full_name');
      return reply.status(400).send({ error: 'Missing repository info' });
    }

    const commitSha = payload.after;
    if (!commitSha || commitSha === '0000000000000000000000000000000000000000') {
      logger.info({ deliveryId, repoFullName }, 'Ignoring non-commit push (branch delete?)');
      return reply.status(200).send({ status: 'ignored', reason: 'no_commit' });
    }

    const ref = payload.ref ?? ''; // "refs/heads/main"
    const branch = ref.replace('refs/heads/', '');

    // Look up the app by repo + branch
    const [app] = await db
      .select()
      .from(apps)
      .where(eq(apps.repoFullName, repoFullName))
      .limit(1);

    if (!app || app.status === 'deleted') {
      logger.warn({ repoFullName }, 'Webhook received for unknown or deleted app');
      return reply.status(200).send({ status: 'ignored', reason: 'app_not_found' });
    }

    // Verify the HMAC signature using the app's webhook secret
    const secret = app.webhookSecret;
    if (!secret) {
      logger.error({ appId: app.id }, 'App has no webhook secret configured');
      return reply.status(200).send({ status: 'ignored', reason: 'no_secret' });
    }

    if (!verifyHmac(rawBody, signature, secret)) {
      logger.warn({ appId: app.id, deliveryId }, 'Webhook HMAC signature verification failed');
      throw new WebhookVerificationError('Invalid webhook signature');
    }

    // Verify the branch matches
    if (branch !== app.branch) {
      logger.info(
        { appId: app.id, expected: app.branch, received: branch },
        'Push event branch does not match app branch - ignoring',
      );
      return reply.status(200).send({ status: 'ignored', reason: 'branch_mismatch' });
    }

    // Get the user's GitHub token
    const [user] = await db
      .select({ githubToken: users.githubToken })
      .from(users)
      .where(eq(users.id, app.userId))
      .limit(1);

    if (!user?.githubToken) {
      logger.warn({ appId: app.id, userId: app.userId }, 'User has no GitHub token - cannot build');
      return reply.status(200).send({ status: 'ignored', reason: 'no_token' });
    }

    // Create deployment record
    const commitMessage = payload.head_commit?.message ?? null;

    const [deployment] = await db
      .insert(deployments)
      .values({
        appId: app.id,
        userId: app.userId,
        commitSha,
        commitMessage,
        branch,
        status: 'queued',
      })
      .returning();

    logger.info(
      { deploymentId: deployment.id, appId: app.id, commitSha, repo: repoFullName },
      'Deployment created from webhook push',
    );

    // Build clone URL with embedded token for the worker
    const cloneUrl = `https://x-access-token:${user.githubToken}@github.com/${repoFullName}.git`;

    // Enqueue the build job
    await buildQueue.add('build', {
      deploymentId: deployment.id,
      appId: app.id,
      userId: app.userId,
      repoFullName,
      branch,
      commitSha,
      cloneUrl,
      githubToken: user.githubToken,
      envVars: app.envVars as Record<string, string> | undefined,
    });

    logger.info(
      { deploymentId: deployment.id, jobName: 'build' },
      'Build job enqueued',
    );

    return reply.status(200).send({
      status: 'queued',
      deploymentId: deployment.id,
      commitSha,
    });
  });
}

// ─── HMAC Verification ─────────────────────────────────────────────

/**
 * Verify a GitHub webhook HMAC-SHA256 signature using timing-safe comparison.
 */
function verifyHmac(payload: Buffer, signature: string, secret: string): boolean {
  const expected = `sha256=${crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('hex')}`;

  if (signature.length !== expected.length) {
    return false;
  }

  return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}

// ─── Types ─────────────────────────────────────────────────────────

interface GitHubPushPayload {
  ref?: string;
  after?: string;
  repository?: {
    full_name?: string;
    clone_url?: string;
  };
  head_commit?: {
    message?: string;
    id?: string;
  } | null;
}
