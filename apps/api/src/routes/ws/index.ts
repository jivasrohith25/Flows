/**
 * WebSocket routes for real-time streaming.
 *
 * Provides:
 *   /ws/logs/:deploymentId  — Stream build logs line-by-line as they're written
 *   /ws/status/:appId       — Stream deployment status changes for an app
 *
 * Uses Fastify WebSocket plugin. Each connection joins a room-like
 * Set keyed by deploymentId or appId.
 */

import type { FastifyInstance } from 'fastify';
import { db } from '../../db/index.js';
import { deployments, buildLogs } from '../../db/schema.js';
import { eq } from 'drizzle-orm';
import { logger } from '../../lib/logger.js';

// In-memory subscription stores.
// In production these would be Redis Pub/Sub, but for a single-node
// deployment an in-memory Map is sufficient.
const logSubscribers = new Map<string, Set<{ send: (data: string) => void }>>();
const statusSubscribers = new Map<string, Set<{ send: (data: string) => void }>>();

/**
 * Broadcast a build log line to all subscribers of a deployment.
 */
export function broadcastLogLine(
  deploymentId: string,
  lineNumber: number,
  content: string,
  stream: 'stdout' | 'stderr',
): void {
  const subscribers = logSubscribers.get(deploymentId);
  if (!subscribers || subscribers.size === 0) return;

  const message = JSON.stringify({
    type: 'log',
    deploymentId,
    lineNumber,
    content,
    stream,
    timestamp: new Date().toISOString(),
  });

  for (const sub of subscribers) {
    try {
      sub.send(message);
    } catch {
      subscribers.delete(sub);
    }
  }
}

/**
 * Broadcast a deployment status change to all subscribers of an app.
 */
export function broadcastStatus(
  appId: string,
  deploymentId: string,
  status: string,
  details?: Record<string, unknown>,
): void {
  const subscribers = statusSubscribers.get(appId);
  if (!subscribers || subscribers.size === 0) return;

  const message = JSON.stringify({
    type: 'status',
    appId,
    deploymentId,
    status,
    details: details ?? {},
    timestamp: new Date().toISOString(),
  });

  for (const sub of subscribers) {
    try {
      sub.send(message);
    } catch {
      subscribers.delete(sub);
    }
  }
}

export default async function wsRoutes(fastify: FastifyInstance) {
  // ─── Build Logs Stream ──────────────────────────────────────────

  fastify.get('/ws/logs/:deploymentId', { websocket: true }, (socket, request) => {
    const { deploymentId } = request.params as { deploymentId: string };
    logger.info({ deploymentId }, 'WebSocket client connected for build logs');

    // Register subscriber
    if (!logSubscribers.has(deploymentId)) {
      logSubscribers.set(deploymentId, new Set());
    }
    const subscriber = { send: (data: string) => socket.send(data) };
    logSubscribers.get(deploymentId)!.add(subscriber);

    // Send existing logs as a replay on connect
    db.select({
      lineNumber: buildLogs.lineNumber,
      content: buildLogs.content,
      stream: buildLogs.stream,
      timestamp: buildLogs.timestamp,
    })
      .from(buildLogs)
      .where(eq(buildLogs.deploymentId, deploymentId))
      .orderBy(buildLogs.lineNumber)
      .then((existingLogs) => {
        const replay = JSON.stringify({
          type: 'replay',
          deploymentId,
          logs: existingLogs,
        });
        socket.send(replay);
      })
      .catch((err) => {
        logger.error({ err, deploymentId }, 'Failed to fetch existing logs for WS replay');
      });

    // Handle disconnection
    socket.on('close', () => {
      logSubscribers.get(deploymentId)?.delete(subscriber);
      if (logSubscribers.get(deploymentId)?.size === 0) {
        logSubscribers.delete(deploymentId);
      }
      logger.info({ deploymentId }, 'WebSocket client disconnected from build logs');
    });

    socket.on('error', (err: Error) => {
      logger.error({ err, deploymentId }, 'WebSocket error on build logs');
    });
  });

  // ─── Deployment Status Stream ───────────────────────────────────

  fastify.get('/ws/status/:appId', { websocket: true }, (socket, request) => {
    const { appId } = request.params as { appId: string };
    logger.info({ appId }, 'WebSocket client connected for status updates');

    if (!statusSubscribers.has(appId)) {
      statusSubscribers.set(appId, new Set());
    }
    const subscriber = { send: (data: string) => socket.send(data) };
    statusSubscribers.get(appId)!.add(subscriber);

    // Send current deployment status on connect
    db.select({
      id: deployments.id,
      status: deployments.status,
      commitSha: deployments.commitSha,
      commitMessage: deployments.commitMessage,
      createdAt: deployments.createdAt,
      finishedAt: deployments.finishedAt,
    })
      .from(deployments)
      .where(eq(deployments.appId, appId))
      .orderBy(deployments.createdAt)
      .limit(10)
      .then((recent) => {
        const replay = JSON.stringify({
          type: 'status-replay',
          appId,
          deployments: recent,
        });
        socket.send(replay);
      })
      .catch((err) => {
        logger.error({ err, appId }, 'Failed to fetch status for WS replay');
      });

    socket.on('close', () => {
      statusSubscribers.get(appId)?.delete(subscriber);
      if (statusSubscribers.get(appId)?.size === 0) {
        statusSubscribers.delete(appId);
      }
      logger.info({ appId }, 'WebSocket client disconnected from status updates');
    });

    socket.on('error', (err: Error) => {
      logger.error({ err, appId }, 'WebSocket error on status updates');
    });
  });
}
