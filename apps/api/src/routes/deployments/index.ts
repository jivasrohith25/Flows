/**
 * Deployment management routes.
 *
 * All routes require authentication.
 *
 * Routes:
 *   GET    /api/deployments       — List deployments across all user's apps (paginated)
 *   GET    /api/apps/:appId/deployments — List deployments for a specific app
 *   POST   /api/apps/:appId/deployments/rollback — Rollback to a previous deployment
 *   GET    /api/deployments/:id   — Get deployment details with build logs
 */

import type { FastifyInstance } from 'fastify';
import { db } from '../../db/index.js';
import { deployments, apps, buildLogs } from '../../db/schema.js';
import { eq, and, desc, count, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { NotFoundError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';

// ─── Validation Schemas ───────────────────────────────────────────

const listDeploymentsSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const appIdParams = z.object({
  appId: z.string().uuid('App ID must be a valid UUID'),
});

const deploymentIdParams = z.object({
  id: z.string().uuid('Deployment ID must be a valid UUID'),
});

const rollbackSchema = z.object({
  deploymentId: z.string().uuid('Deployment ID must be a valid UUID'),
});

export default async function deploymentRoutes(fastify: FastifyInstance) {
  // ─── List Deployments (all user apps) ───────────────────────────

  fastify.get('/api/deployments', async (request) => {
    await request.authenticate();
    const query = listDeploymentsSchema.parse(request.query);

    // Get user's app IDs first
    const userApps = await db
      .select({ id: apps.id })
      .from(apps)
      .where(eq(apps.userId, request.user.userId));

    const appIds = userApps.map((a) => a.id);

    if (appIds.length === 0) {
      return { data: [], meta: { page: query.page, limit: query.limit, total: 0, totalPages: 0 } };
    }

    const offset = (query.page - 1) * query.limit;

    const [rows, totalResult] = await Promise.all([
      db
        .select({
          id: deployments.id,
          appId: deployments.appId,
          appName: apps.name,
          commitSha: deployments.commitSha,
          commitMessage: deployments.commitMessage,
          branch: deployments.branch,
          status: deployments.status,
          imageUri: deployments.imageUri,
          buildDurationMs: deployments.buildDurationMs,
          deployDurationMs: deployments.deployDurationMs,
          errorMessage: deployments.errorMessage,
          createdAt: deployments.createdAt,
          finishedAt: deployments.finishedAt,
        })
        .from(deployments)
        .innerJoin(apps, eq(deployments.appId, apps.id))
        .where(and(
          inArray(deployments.appId, appIds as [string, ...string[]]),
        ))
        .orderBy(desc(deployments.createdAt))
        .limit(query.limit)
        .offset(offset),

      db
        .select({ total: count() })
        .from(deployments)
        .where(inArray(deployments.appId, appIds as [string, ...string[]])),
    ]);

    const total = totalResult[0]?.total ?? 0;

    return {
      data: rows,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  });

  // ─── List Deployments for a specific app ───────────────────────

  fastify.get('/api/apps/:appId/deployments', async (request) => {
    await request.authenticate();
    const { appId } = appIdParams.parse(request.params);
    const query = listDeploymentsSchema.parse(request.query);

    // Verify ownership
    const [app] = await db
      .select({ id: apps.id })
      .from(apps)
      .where(and(eq(apps.id, appId), eq(apps.userId, request.user.userId)))
      .limit(1);

    if (!app) {
      throw new NotFoundError('App', appId);
    }

    const offset = (query.page - 1) * query.limit;

    const [rows, totalResult] = await Promise.all([
      db
        .select({
          id: deployments.id,
          commitSha: deployments.commitSha,
          commitMessage: deployments.commitMessage,
          branch: deployments.branch,
          status: deployments.status,
          imageUri: deployments.imageUri,
          buildDurationMs: deployments.buildDurationMs,
          deployDurationMs: deployments.deployDurationMs,
          errorMessage: deployments.errorMessage,
          createdAt: deployments.createdAt,
          finishedAt: deployments.finishedAt,
        })
        .from(deployments)
        .where(eq(deployments.appId, appId))
        .orderBy(desc(deployments.createdAt))
        .limit(query.limit)
        .offset(offset),

      db
        .select({ total: count() })
        .from(deployments)
        .where(eq(deployments.appId, appId)),
    ]);

    const total = totalResult[0]?.total ?? 0;

    return {
      data: rows,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  });

  // ─── Get Single Deployment with Build Logs ─────────────────────

  fastify.get('/api/deployments/:id', async (request) => {
    await request.authenticate();
    const { id } = deploymentIdParams.parse(request.params);

    const [deployment] = await db
      .select()
      .from(deployments)
      .where(eq(deployments.id, id))
      .limit(1);

    if (!deployment) {
      throw new NotFoundError('Deployment', id);
    }

    // Verify the user owns the app this deployment belongs to
    const [app] = await db
      .select({ id: apps.id })
      .from(apps)
      .where(and(eq(apps.id, deployment.appId), eq(apps.userId, request.user.userId)))
      .limit(1);

    if (!app) {
      throw new NotFoundError('Deployment', id);
    }

    // Fetch build logs
    const logs = await db
      .select({
        lineNumber: buildLogs.lineNumber,
        content: buildLogs.content,
        stream: buildLogs.stream,
        timestamp: buildLogs.timestamp,
      })
      .from(buildLogs)
      .where(eq(buildLogs.deploymentId, id))
      .orderBy(buildLogs.lineNumber);

    return {
      ...deployment,
      logs,
    };
  });

  // ─── Rollback to a Previous Deployment ─────────────────────────

  fastify.post('/api/apps/:appId/deployments/rollback', async (request) => {
    await request.authenticate();
    const { appId } = appIdParams.parse(request.params);
    const { deploymentId } = rollbackSchema.parse(request.body);

    // Verify ownership of the app
    const [app] = await db
      .select()
      .from(apps)
      .where(and(eq(apps.id, appId), eq(apps.userId, request.user.userId)))
      .limit(1);

    if (!app || app.status === 'deleted') {
      throw new NotFoundError('App', appId);
    }

    // Find the target deployment
    const [targetDeployment] = await db
      .select()
      .from(deployments)
      .where(and(eq(deployments.id, deploymentId), eq(deployments.appId, appId)))
      .limit(1);

    if (!targetDeployment) {
      throw new NotFoundError('Deployment', deploymentId);
    }

    if (!targetDeployment.imageUri) {
      throw new NotFoundError('Deployment image', deploymentId);
    }

    // Create a new deployment referencing the old image
    const [newDeployment] = await db
      .insert(deployments)
      .values({
        appId: app.id,
        userId: request.user.userId,
        commitSha: targetDeployment.commitSha,
        commitMessage: `Rollback to ${targetDeployment.commitSha.slice(0, 7)} — ${targetDeployment.commitMessage ?? ''}`,
        branch: targetDeployment.branch,
        imageUri: targetDeployment.imageUri,
        status: 'deploying',
      })
      .returning();

    logger.info(
      { deploymentId: newDeployment.id, targetDeploymentId: deploymentId, appId },
      'Rollback deployment initiated',
    );

    return newDeployment;
  });
}
