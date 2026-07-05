/**
 * Build service — orchestrates the Paketo buildpack workflow.
 *
 * Flow:
 *   1. Clone the repository to a temp directory
 *   2. Run `pack build` with the Paketo builder to produce an OCI image
 *   3. Push the image to GitHub Container Registry (GHCR)
 *   4. Clean up the temp directory
 *
 * Build log lines are saved to the database in real-time (via spawn)
 * so the frontend can stream them via WebSocket.
 */

import { spawn, execSync } from 'node:child_process';
import { existsSync, rmSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { db } from '../db/index.js';
import { deployments, buildLogs } from '../db/schema.js';
import { eq } from 'drizzle-orm';
import { logger } from './logger.js';
import { config } from './config.js';
import { broadcastLogLine } from '../routes/ws/index.js';

// Paketo builder image — uses the base builder for smaller image size.
// Switch to 'paketobuildpacks/builder:full' if your app needs compilers.
const PAKETO_BUILDER = 'paketobuildpacks/builder:base';

export interface BuildInput {
  deploymentId: string;
  appId: string;
  userId: string;
  repoFullName: string;
  branch: string;
  commitSha: string;
  cloneUrl: string;
  githubToken: string;
  envVars?: Record<string, string>;
}

export interface BuildResult {
  success: boolean;
  imageUri?: string;
  buildDurationMs: number;
  errorMessage?: string;
}

// ─── Main Build Pipeline ───────────────────────────────────────────

/**
 * Run the full build pipeline for a deployment.
 * Returns the build result with timing info.
 */
export async function runBuild(input: BuildInput): Promise<BuildResult> {
  const startTime = Date.now();
  const workDir = mkdtempSync(join(tmpdir(), `flows-build-${randomUUID()}`));
  let lineCounter = 0;

  try {
    // 1. Mark deployment as building
    await updateDeploymentStatus(input.deploymentId, 'building');

    // 2. Clone the repo
    await appendLog(input.deploymentId, ++lineCounter, `[0.0] Cloning ${input.repoFullName} (${input.branch})...`, 'stdout');
    try {
      cloneRepo(input.cloneUrl, input.branch, input.commitSha, workDir);
      await appendLog(input.deploymentId, ++lineCounter, `[0.3] Cloned commit ${input.commitSha.slice(0, 7)}`, 'stdout');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Clone failed';
      await appendLog(input.deploymentId, ++lineCounter, `[ERR] Clone failed: ${msg}`, 'stderr');
      return failBuild(input.deploymentId, startTime, `Repository clone failed: ${msg}`);
    }

    // 3. Authenticate pack with GHCR
    const repoName = input.repoFullName.split('/')[1] ?? 'app';
    const imageTag = `ghcr.io/${config.GHCR_OWNER}/${repoName}:${input.commitSha}`;
    await appendLog(input.deploymentId, ++lineCounter, `[0.5] Target image: ${imageTag}`, 'stdout');

    await appendLog(input.deploymentId, ++lineCounter, `[0.6] Authenticating with GHCR...`, 'stdout');
    try {
      execSync(`echo "${config.GHCR_TOKEN}" | pack login ghcr.io --username ${config.GHCR_OWNER} --password-stdin`, {
        stdio: 'pipe',
        timeout: 15_000,
      });
      await appendLog(input.deploymentId, ++lineCounter, `[0.7] GHCR auth OK`, 'stdout');
    } catch {
      await appendLog(input.deploymentId, ++lineCounter, `[WARN] GHCR login failed, trying anonymous pull`, 'stdout');
    }

    // 4. Build with Paketo (streams logs in real-time)
    await appendLog(input.deploymentId, ++lineCounter, `[1.0] Starting Paketo build...`, 'stdout');
    const buildSuccess = await runPackBuild(input.deploymentId, workDir, imageTag, input.envVars, lineCounter);
    if (!buildSuccess) {
      return failBuild(input.deploymentId, startTime, 'Paketo build failed');
    }

    // 5. Push to GHCR
    await appendLog(input.deploymentId, ++lineCounter, `[4.0] Pushing image to GHCR...`, 'stdout');
    try {
      execSync(`pack push ${imageTag}`, { stdio: 'pipe', timeout: 300_000 });
      await appendLog(input.deploymentId, ++lineCounter, `[4.5] Push complete`, 'stdout');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Push failed';
      await appendLog(input.deploymentId, ++lineCounter, `[ERR] Push failed: ${msg}`, 'stderr');
      return failBuild(input.deploymentId, startTime, `Image push failed: ${msg}`);
    }

    // 6. Update deployment to 'pushing' (signals image is ready; D7 handles the K8s deploy)
    await appendLog(input.deploymentId, ++lineCounter, `[5.0] Build complete, ready for deployment`, 'stdout');
    const elapsed = Date.now() - startTime;
    await db
      .update(deployments)
      .set({
        status: 'pushing',
        imageUri: imageTag,
        buildDurationMs: elapsed,
      })
      .where(eq(deployments.id, input.deploymentId));

    logger.info({ deploymentId: input.deploymentId, imageTag, duration: elapsed }, 'Build succeeded');
    return { success: true, imageUri: imageTag, buildDurationMs: elapsed };

  } finally {
    // Cleanup temp directory
    cleanupDir(workDir);
  }
}

// ─── Build Command (Real-time Streaming) ───────────────────────────

/**
 * Run `pack build` with spawn, capturing stdout/stderr line-by-line
 * and persisting each line to the build_logs table.
 */
function runPackBuild(
  deploymentId: string,
  workDir: string,
  imageTag: string,
  envVars?: Record<string, string>,
  startLine: number = 0,
): Promise<boolean> {
  return new Promise((resolve) => {
    const envFlags: string[] = [];
    if (envVars) {
      for (const [key, value] of Object.entries(envVars)) {
        envFlags.push('--env', `${key}=${value}`);
      }
    }

    const args = [
      'build', imageTag,
      `--builder`, PAKETO_BUILDER,
      `--path`, workDir,
      '--publish',
      ...envFlags,
    ];

    let lineNum = startLine;
    let stderrOutput = '';

    const child = spawn('pack', args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: config.BUILD_TIMEOUT_MS,
    });

    child.stdout?.on('data', (data: Buffer) => {
      const lines = data.toString().split('\n').filter(Boolean);
      for (const line of lines) {
        lineNum++;
        appendLog(deploymentId, lineNum, line, 'stdout').catch(() => {});
      }
    });

    child.stderr?.on('data', (data: Buffer) => {
      const chunk = data.toString();
      stderrOutput += chunk;
      const lines = chunk.split('\n').filter(Boolean);
      for (const line of lines) {
        lineNum++;
        appendLog(deploymentId, lineNum, line, 'stderr').catch(() => {});
      }
    });

    child.on('close', (code) => {
      if (code === 0) {
        resolve(true);
      } else {
        logger.warn({ deploymentId, exitCode: code }, 'Pack build exited with non-zero code');
        resolve(false);
      }
    });

    child.on('error', (err: Error) => {
      logger.error({ err, deploymentId }, 'Pack build spawn error');
      appendLog(deploymentId, ++lineNum, `[ERR] ${err.message}`, 'stderr').catch(() => {});
      resolve(false);
    });
  });
}

// ─── Helpers ───────────────────────────────────────────────────────

/**
 * Shallow clone the repo at the exact commit.
 */
function cloneRepo(cloneUrl: string, _branch: string, commitSha: string, workDir: string): void {
  execSync(
    `git init && git remote add origin "${cloneUrl}" && git fetch --depth 1 origin ${commitSha} && git checkout ${commitSha}`,
    { cwd: workDir, stdio: 'pipe', timeout: 120_000 },
  );
}

/**
 * Insert a build log row and broadcast it via WebSocket.
 */
async function appendLog(
  deploymentId: string,
  lineNumber: number,
  content: string,
  stream: 'stdout' | 'stderr',
): Promise<void> {
  if (!content.trim()) return;
  try {
    await db.insert(buildLogs).values({ deploymentId, lineNumber, content, stream });
    // Broadcast to WebSocket subscribers
    broadcastLogLine(deploymentId, lineNumber, content, stream);
  } catch (err: unknown) {
    logger.error({ err, deploymentId }, 'Failed to save build log');
  }
}

/**
 * Mark a deployment as failed and return a BuildResult.
 */
async function failBuild(
  deploymentId: string,
  startTime: number,
  errorMessage: string,
): Promise<BuildResult> {
  const elapsed = Date.now() - startTime;
  logger.error({ deploymentId, errorMessage }, 'Build failed');
  await db
    .update(deployments)
    .set({
      status: 'failed',
      errorMessage,
      buildDurationMs: elapsed,
      finishedAt: new Date(),
    })
    .where(eq(deployments.id, deploymentId));

  return { success: false, buildDurationMs: elapsed, errorMessage };
}

/**
 * Update deployment status.
 */
async function updateDeploymentStatus(deploymentId: string, status: string): Promise<void> {
  await db
    .update(deployments)
    .set({ status: status as never })
    .where(eq(deployments.id, deploymentId));
}

/**
 * Remove temp build directory.
 */
function cleanupDir(dir: string): void {
  if (existsSync(dir)) {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch (err: unknown) {
      logger.warn({ err, dir }, 'Failed to clean up build directory');
    }
  }
}
