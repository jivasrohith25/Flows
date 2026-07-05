/**
 * BullMQ queue configuration for Flows.
 *
 * Provides:
 *   - buildQueue — jobs pushed by webhook receiver, consumed by the build worker
 *   - closeQueue — graceful shutdown
 *   - getQueueMetrics — queue depth counts
 */

import { Queue } from 'bullmq';
import { config } from './config.js';
import { logger } from './logger.js';

// BullMQ connection configuration.
// Uses the Redis URL parsed into host/port/db for compatibility.
function parseRedisUrl(url: string): { host: string; port: number; db?: number } {
  try {
    const u = new URL(url);
    return {
      host: u.hostname,
      port: parseInt(u.port || '6379', 10),
      db: u.pathname ? parseInt(u.pathname.slice(1), 10) || 0 : 0,
    };
  } catch {
    return { host: 'localhost', port: 6379 };
  }
}

const connection = parseRedisUrl(config.REDIS_URL);

// ─── Build Queue ───────────────────────────────────────────────────

export interface BuildJobData {
  /** The deployment UUID we created for this build. */
  deploymentId: string;
  /** The app UUID this deployment belongs to. */
  appId: string;
  /** The user UUID who owns the app. */
  userId: string;
  /** Full GitHub repo name (e.g. "user/repo"). */
  repoFullName: string;
  /** Git branch to build. */
  branch: string;
  /** Commit SHA that triggered this build. */
  commitSha: string;
  /** Clone URL with embedded token for auth. */
  cloneUrl: string;
  /** GitHub token for GHCR push. */
  githubToken: string;
  /** Webhook secret (used to verify, already passed). */
  webhookSecret?: string;
  /** Environment variables for the build. */
  envVars?: Record<string, string>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const buildQueue = new Queue<any>('build-queue', {
  connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 10_000,
    },
    removeOnComplete: {
      age: 86400 * 7, // keep completed jobs for 7 days
      count: 1000,
    },
    removeOnFail: {
      age: 86400 * 30, // keep failed jobs for 30 days
    },
  },
});

// ─── Queue Metrics ─────────────────────────────────────────────────

export async function getQueueMetrics() {
  const [waiting, active, completed, failed, delayed] = await Promise.all([
    buildQueue.getWaitingCount(),
    buildQueue.getActiveCount(),
    buildQueue.getCompletedCount(),
    buildQueue.getFailedCount(),
    buildQueue.getDelayedCount(),
  ]);

  return { waiting, active, completed, failed, delayed };
}

// ─── Graceful Shutdown ─────────────────────────────────────────────

export async function closeQueue() {
  await buildQueue.close();
  logger.info('BullMQ queue closed');
}
