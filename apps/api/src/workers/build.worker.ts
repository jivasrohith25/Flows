/**
 * Flows Build Worker — processes build jobs from the BullMQ queue.
 *
 * This worker runs as a separate process (or k8s pod) and:
 *   1. Picks up build jobs from the 'build-queue'
 *   2. Clones the repo
 *   3. Runs Paketo buildpacks to build an OCI image
 *   4. Pushes to GHCR
 *   5. Deploys to K8s (applies Deployment, Service, Ingress, HPA)
 *   6. Updates deployment status through the lifecycle
 *
 * Requires: Docker socket access, Pack CLI, git, kubeconfig
 */

import { Worker } from 'bullmq';
import { config } from '../lib/config.js';
import { logger } from '../lib/logger.js';
import { closeConnection, db } from '../db/index.js';
import { deployments, apps } from '../db/schema.js';
import { eq } from 'drizzle-orm';
import { runBuild, type BuildInput } from '../lib/build.service.js';
import { deployToK8s } from '../lib/k8s.service.js';
import { getQueueMetrics, closeQueue } from '../lib/queue.js';

// ─── Redis Connection ─────────────────────────────────────────────

function parseRedisUrl(url: string): { host: string; port: number; db?: number } {
  try {
    const u = new URL(url);
    return {
      host: u.hostname,
      port: parseInt(u.port || '6379', 10),
      db: parseInt((u.pathname || '/').slice(1) || '0', 10) || 0,
    };
  } catch {
    return { host: 'localhost', port: 6379 };
  }
}

const connection = parseRedisUrl(config.REDIS_URL);

// ─── Main ─────────────────────────────────────────────────────────

async function main() {
  logger.info('');
  logger.info('+------------------------------------------+');
  logger.info('|     Flows Build Worker Started           |');
  logger.info('+------------------------------------------+');
  logger.info('');
  logger.info(`  Concurrency: ${config.BUILD_CONCURRENCY}`);
  logger.info(`  Timeout:     ${config.BUILD_TIMEOUT_MS}ms`);
  logger.info(`  Queue:       build-queue`);
  logger.info('');

  const worker = new Worker(
    'build-queue',
    async (job) => {
      const data = job.data as BuildInput;
      logger.info(
        { deploymentId: data.deploymentId, repo: data.repoFullName, commitSha: data.commitSha },
        `Processing build job ${job.id}`,
      );

      // Validate required fields
      if (!data.deploymentId || !data.cloneUrl || !data.repoFullName) {
        throw new Error('Invalid job data: deploymentId, cloneUrl, and repoFullName are required');
      }

      // ── Step 1: Build ─────────────────────────────────────────
      logger.info({ deploymentId: data.deploymentId }, 'Starting build phase');
      const buildResult = await runBuild(data);

      if (!buildResult.success || !buildResult.imageUri) {
        throw new Error(buildResult.errorMessage ?? 'Build failed');
      }

      logger.info(
        { deploymentId: data.deploymentId, imageUri: buildResult.imageUri, duration: buildResult.buildDurationMs },
        'Build phase completed, starting deploy phase',
      );

      // Update deployment status to 'deploying'
      await db
        .update(deployments)
        .set({ status: 'deploying' })
        .where(eq(deployments.id, data.deploymentId));

      // ── Step 2: Deploy to K8s ────────────────────────────────
      // Fetch app details for the deploy config
      const [app] = await db
        .select({
          name: apps.name,
          subdomain: apps.subdomain,
          envVars: apps.envVars,
        })
        .from(apps)
        .where(eq(apps.id, data.appId))
        .limit(1);

      if (!app) {
        throw new Error(`App ${data.appId} not found for deployment`);
      }

      const deployStart = Date.now();
      try {
        const deployResult = await deployToK8s({
          appId: data.appId,
          appName: app.name,
          imageUri: buildResult.imageUri,
          subdomain: app.subdomain,
          domain: config.DOMAIN,
          envVars: app.envVars as Record<string, string> | undefined,
          replicas: 1,
          containerPort: 8080,
        });

        const deployDurationMs = Date.now() - deployStart;

        logger.info(
          {
            deploymentId: data.deploymentId,
            namespace: deployResult.namespace,
            deploymentName: deployResult.deploymentName,
            ingressName: deployResult.ingressName,
            duration: deployDurationMs,
          },
          'Deploy to K8s completed',
        );

        // Update deployment to 'live'
        await db
          .update(deployments)
          .set({
            status: 'live',
            deployDurationMs,
            finishedAt: new Date(),
          })
          .where(eq(deployments.id, data.deploymentId));

        return {
          buildResult,
          deployResult,
          status: 'live',
        };
      } catch (deployErr: unknown) {
        const errMsg = deployErr instanceof Error ? deployErr.message : 'K8s deploy failed';
        logger.error({ err: deployErr, deploymentId: data.deploymentId }, 'K8s deploy failed');

        await db
          .update(deployments)
          .set({
            status: 'failed',
            errorMessage: errMsg,
            deployDurationMs: Date.now() - deployStart,
            finishedAt: new Date(),
          })
          .where(eq(deployments.id, data.deploymentId));

        throw new Error(errMsg);
      }
    },
    {
      connection,
      concurrency: config.BUILD_CONCURRENCY,
      lockDuration: config.BUILD_TIMEOUT_MS + 300_000, // build + deploy
      maxStalledCount: 3,
      stalledInterval: 60_000,
      removeOnComplete: { age: 86400 * 7 },
      removeOnFail: { age: 86400 * 30 },
    },
  );

  worker.on('completed', async (job) => {
    logger.info({ jobId: job.id, deploymentId: job.data.deploymentId }, 'Job completed');
  });

  worker.on('failed', async (job, err) => {
    const attempts = job?.attemptsMade ?? 0;
    logger.error(
      { jobId: job?.id, deploymentId: job?.data.deploymentId, attempts, err },
      `Job failed (attempt ${attempts})`,
    );

    if (job && attempts >= 3) {
      try {
        await db
          .update(deployments)
          .set({
            status: 'failed',
            errorMessage: err.message,
            finishedAt: new Date(),
          })
          .where(eq(deployments.id, job.data.deploymentId));
      } catch (dbErr: unknown) {
        logger.error({ err: dbErr, deploymentId: job.data.deploymentId }, 'Failed to update deployment status');
      }
    }
  });

  worker.on('error', (err) => {
    logger.error({ err }, 'BullMQ worker error');
  });

  // Queue metrics every 60s
  const metricsInterval = setInterval(async () => {
    try {
      const metrics = await getQueueMetrics();
      logger.info({ metrics }, 'Queue metrics');
    } catch {
      // ignore
    }
  }, 60_000);

  // ─── Graceful Shutdown ────────────────────────────────────────

  const shutdown = async (signal: NodeJS.Signals) => {
    logger.info(`Received ${signal}, shutting down worker gracefully...`);
    clearInterval(metricsInterval);
    await worker.close(true);
    await closeQueue();
    await closeConnection();
    logger.info('Worker shut down complete');
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((error) => {
  logger.fatal({ err: error }, 'Failed to start build worker');
  process.exit(1);
});
