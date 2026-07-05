/**
 * App CRUD API routes.
 *
 * All routes require authentication (via auth plugin).
 *
 * Routes:
 *   GET    /api/apps       - List user's apps (paginated)
 *   POST   /api/apps       - Create a new app (auto-registers GitHub webhook)
 *   GET    /api/apps/:id   - Get app details with recent deployments
 *   PUT    /api/apps/:id   - Update app configuration
 *   DELETE /api/apps/:id   - Soft-delete app (removes GitHub webhook)
 */

import type { FastifyInstance } from 'fastify';
import { db } from '../../db/index.js';
import { apps, deployments, users } from '../../db/schema.js';
import { eq, and, desc, count, ne, inArray } from 'drizzle-orm';
import { createAppSchema, updateAppSchema, listAppsSchema, appIdParams } from './schema.js';
import { NotFoundError, ConflictError, ValidationError } from '../../lib/errors.js';
import { createWebhook, deleteWebhook } from '../../lib/github.js';
import { generateSecret } from '../../lib/crypto.js';
import { config } from '../../lib/config.js';
import { logger } from '../../lib/logger.js';

export default async function appRoutes(fastify: FastifyInstance) {
  // --- List Apps -----------------------------------------------------------

  fastify.get('/api/apps', async (request) => {
    await request.authenticate();
    const query = listAppsSchema.parse(request.query);

    const conditions = [eq(apps.userId, request.user.userId)];
    if (query.status) {
      conditions.push(eq(apps.status, query.status));
    }

    const offset = (query.page - 1) * query.limit;

    const [appRows, totalResult] = await Promise.all([
      db
        .select({
          id: apps.id,
          name: apps.name,
          repoFullName: apps.repoFullName,
          repoUrl: apps.repoUrl,
          branch: apps.branch,
          subdomain: apps.subdomain,
          status: apps.status,
          updatedAt: apps.updatedAt,
          createdAt: apps.createdAt,
        })
        .from(apps)
        .where(and(...conditions))
        .orderBy(desc(apps.createdAt))
        .limit(query.limit)
        .offset(offset),

      db
        .select({ total: count() })
        .from(apps)
        .where(and(...conditions)),
    ]);

    // Fetch latest deployment for each app
    const appIds = appRows.map((a) => a.id);
    const latestDeployments = appIds.length > 0
      ? await db
          .select()
          .from(deployments)
          .where(and(
            inArray(deployments.appId, appIds as [string, ...string[]]),
          ))
          .orderBy(desc(deployments.createdAt))
      : [];

    const deployMap = new Map<string, typeof latestDeployments[0]>();
    for (const dep of latestDeployments) {
      if (!deployMap.has(dep.appId)) {
        deployMap.set(dep.appId, dep);
      }
    }

    const data = appRows.map((app) => ({
      ...app,
      lastDeployment: deployMap.get(app.id) ?? null,
    }));

    const total = totalResult[0]?.total ?? 0;

    return {
      data,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  });

  // --- Create App ----------------------------------------------------------

  fastify.post('/api/apps', async (request, reply) => {
    await request.authenticate();
    const input = createAppSchema.parse(request.body);

    // Get the user's GitHub token
    const [user] = await db
      .select({ githubToken: users.githubToken })
      .from(users)
      .where(eq(users.id, request.user.userId))
      .limit(1);

    if (!user?.githubToken) {
      throw new ValidationError(
        'GitHub account not connected. Please login via GitHub OAuth first.',
      );
    }

    // Check for duplicate name under this user
    const [existing] = await db
      .select({ id: apps.id })
      .from(apps)
      .where(
        and(eq(apps.userId, request.user.userId), eq(apps.name, input.name), ne(apps.status, 'deleted')),
      )
      .limit(1);

    if (existing) {
      throw new ConflictError(`An app named "${input.name}" already exists`);
    }

    // Check for duplicate subdomain
    const [existingSub] = await db
      .select({ id: apps.id })
      .from(apps)
      .where(eq(apps.subdomain, input.subdomain))
      .limit(1);

    if (existingSub) {
      throw new ConflictError(`Subdomain "${input.subdomain}" is already taken`);
    }

    // Generate webhook secret and create GitHub webhook
    const webhookSecret = generateSecret();

    let webhookId: number | null = null;
    try {
      const webhookUrl = config.WEBHOOK_URL || `${config.DOMAIN}/api/webhooks/github`;
      const hook = await createWebhook(user.githubToken, input.repoFullName, webhookUrl, webhookSecret);
      webhookId = hook?.id ?? null;
    } catch (error: unknown) {
      logger.warn(
        { err: error, repo: input.repoFullName },
        'Failed to create webhook during app creation - continuing without it',
      );
    }

    // Insert the app
    const [app] = await db
      .insert(apps)
      .values({
        userId: request.user.userId,
        name: input.name,
        repoFullName: input.repoFullName,
        repoUrl: `https://github.com/${input.repoFullName}`,
        branch: input.branch,
        webhookId,
        webhookSecret: webhookSecret,
        subdomain: input.subdomain,
        envVars: input.envVars,
        status: 'active',
      })
      .returning();

    logger.info(
      { appId: app.id, name: app.name, userId: request.user.userId },
      'App created successfully',
    );

    reply.code(201);
    return app;
  });

  // --- Get App -------------------------------------------------------------

  fastify.get('/api/apps/:id', async (request) => {
    await request.authenticate();
    const { id } = appIdParams.parse(request.params);

    const [app] = await db
      .select()
      .from(apps)
      .where(and(eq(apps.id, id), eq(apps.userId, request.user.userId)))
      .limit(1);

    if (!app || app.status === 'deleted') {
      throw new NotFoundError('App', id);
    }

    // Fetch recent deployments
    const recentDeployments = await db
      .select({
        id: deployments.id,
        commitSha: deployments.commitSha,
        commitMessage: deployments.commitMessage,
        branch: deployments.branch,
        status: deployments.status,
        buildDurationMs: deployments.buildDurationMs,
        deployDurationMs: deployments.deployDurationMs,
        errorMessage: deployments.errorMessage,
        createdAt: deployments.createdAt,
        finishedAt: deployments.finishedAt,
      })
      .from(deployments)
      .where(eq(deployments.appId, app.id))
      .orderBy(desc(deployments.createdAt))
      .limit(20);

    return {
      ...app,
      deployments: recentDeployments,
    };
  });

  // --- Update App ----------------------------------------------------------

  fastify.put('/api/apps/:id', async (request) => {
    await request.authenticate();
    const { id } = appIdParams.parse(request.params);
    const input = updateAppSchema.parse(request.body);

    // Verify ownership
    const [existing] = await db
      .select()
      .from(apps)
      .where(and(eq(apps.id, id), eq(apps.userId, request.user.userId)))
      .limit(1);

    if (!existing || existing.status === 'deleted') {
      throw new NotFoundError('App', id);
    }

    // Build update object
    const updateData: Record<string, unknown> = {};
    if (input.name !== undefined) updateData.name = input.name;
    if (input.branch !== undefined) updateData.branch = input.branch;
    if (input.subdomain !== undefined) {
      // Check subdomain uniqueness (exclude current app)
      const [dup] = await db
        .select({ id: apps.id })
        .from(apps)
        .where(and(eq(apps.subdomain, input.subdomain), ne(apps.id, id)))
        .limit(1);
      if (dup) {
        throw new ConflictError(`Subdomain "${input.subdomain}" is already taken`);
      }
      updateData.subdomain = input.subdomain;
    }
    if (input.envVars !== undefined) updateData.envVars = input.envVars;
    if (input.status !== undefined) updateData.status = input.status;
    updateData.updatedAt = new Date();

    const [updated] = await db
      .update(apps)
      .set(updateData)
      .where(eq(apps.id, id))
      .returning();

    logger.info({ appId: id }, 'App updated');
    return updated;
  });

  // --- Delete App ----------------------------------------------------------

  fastify.delete('/api/apps/:id', async (request) => {
    await request.authenticate();
    const { id } = appIdParams.parse(request.params);

    // Verify ownership
    const [existing] = await db
      .select()
      .from(apps)
      .where(and(eq(apps.id, id), eq(apps.userId, request.user.userId)))
      .limit(1);

    if (!existing || existing.status === 'deleted') {
      throw new NotFoundError('App', id);
    }

    // Delete GitHub webhook if we have one
    if (existing.webhookId && existing.repoFullName) {
      try {
        const [user] = await db
          .select({ githubToken: users.githubToken })
          .from(users)
          .where(eq(users.id, request.user.userId))
          .limit(1);

        if (user?.githubToken) {
          await deleteWebhook(user.githubToken, existing.repoFullName, existing.webhookId);
        }
      } catch (error: unknown) {
        logger.warn({ err: error, appId: id }, 'Failed to delete webhook during app deletion');
      }
    }

    // Soft-delete: set status to 'deleted' and update timestamp
    await db
      .update(apps)
      .set({ status: 'deleted', updatedAt: new Date() })
      .where(eq(apps.id, id));

    logger.info({ appId: id, name: existing.name }, 'App soft-deleted');
    return { success: true, message: 'App deleted successfully' };
  });
}
