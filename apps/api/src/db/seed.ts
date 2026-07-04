import { db, closeConnection } from "./index.js";
import { users, apps, deployments, buildLogs, auditLogs } from "./schema.js";
import { logger } from "../lib/logger.js";
import { generateSecret } from "../lib/crypto.js";

async function seed() {
  logger.info("Seeding database...");

  // -- Users --
  const [alice] = await db
    .insert(users)
    .values({
      githubId: 10001,
      username: "alice_demo",
      email: "alice@example.com",
      avatarUrl: "https://avatars.githubusercontent.com/u/10001",
      githubToken: generateSecret(16),
      displayName: "Alice Demo",
    })
    .returning();

  const [bob] = await db
    .insert(users)
    .values({
      githubId: 10002,
      username: "bob_demo",
      email: "bob@example.com",
      avatarUrl: "https://avatars.githubusercontent.com/u/10002",
      githubToken: generateSecret(16),
      displayName: "Bob Demo",
    })
    .returning();

  logger.info("Users seeded: alice, bob");

  // -- Apps --
  const [app1] = await db
    .insert(apps)
    .values({
      userId: alice.id,
      name: "my-express-api",
      repoFullName: "alice_demo/my-express-api",
      repoUrl: "https://github.com/alice_demo/my-express-api",
      branch: "main",
      webhookId: 50001,
      webhookSecret: generateSecret(),
      subdomain: "api",
      envVars: { NODE_ENV: "production", PORT: "3000" },
      status: "active",
    })
    .returning();

  const [app2] = await db
    .insert(apps)
    .values({
      userId: alice.id,
      name: "nextjs-blog",
      repoFullName: "alice_demo/nextjs-blog",
      repoUrl: "https://github.com/alice_demo/nextjs-blog",
      branch: "main",
      webhookId: 50002,
      webhookSecret: generateSecret(),
      subdomain: "blog",
      envVars: { NEXT_PUBLIC_URL: "https://blog.flows.local" },
      status: "active",
    })
    .returning();

  const [app3] = await db
    .insert(apps)
    .values({
      userId: bob.id,
      name: "rust-worker",
      repoFullName: "bob_demo/rust-worker",
      repoUrl: "https://github.com/bob_demo/rust-worker",
      branch: "main",
      webhookId: 50003,
      webhookSecret: generateSecret(),
      subdomain: "worker",
      envVars: {},
      status: "active",
    })
    .returning();

  logger.info("Apps seeded: my-express-api, nextjs-blog, rust-worker");

  // -- Deployments --
  const [dep1] = await db
    .insert(deployments)
    .values({
      appId: app1.id,
      userId: alice.id,
      commitSha: "a1b2c3d4e5f6",
      commitMessage: "Add health check endpoint",
      branch: "main",
      imageUri: "ghcr.io/flows-user/my-express-api:a1b2c3d4e5f6",
      status: "live",
      buildDurationMs: 45000,
      deployDurationMs: 12000,
      finishedAt: new Date(),
    })
    .returning();

  await db.insert(deployments).values({
    appId: app1.id,
    userId: alice.id,
    commitSha: "b2c3d4e5f6a1",
    commitMessage: "Fix CORS configuration",
    branch: "main",
    status: "failed",
    buildDurationMs: 38000,
    errorMessage: "Build failed: npm test exited with code 1",
    finishedAt: new Date(Date.now() - 600000),
  });

  const [dep2] = await db
    .insert(deployments)
    .values({
      appId: app2.id,
      userId: alice.id,
      commitSha: "c3d4e5f6a1b2",
      commitMessage: "Update homepage layout",
      branch: "main",
      imageUri: "ghcr.io/flows-user/nextjs-blog:c3d4e5f6a1b2",
      status: "live",
      buildDurationMs: 62000,
      deployDurationMs: 15000,
      finishedAt: new Date(Date.now() - 300000),
    })
    .returning();

  const [dep3] = await db
    .insert(deployments)
    .values({
      appId: app3.id,
      userId: bob.id,
      commitSha: "d4e5f6a1b2c3",
      commitMessage: "Optimize worker pool",
      branch: "main",
      imageUri: "ghcr.io/flows-user/rust-worker:d4e5f6a1b2c3",
      status: "deploying",
      buildDurationMs: 120000,
    })
    .returning();

  logger.info(`Deployments seeded: ${[dep1, dep2, dep3].length} entries`);

  // -- Build Logs --
  const buildLogEntries = [
    { deploymentId: dep1.id, lineNumber: 1, content: "[0.1] Cloning repository...", stream: "stdout" },
    { deploymentId: dep1.id, lineNumber: 2, content: "[0.3] Running: git clone --depth 1 --branch main https://github.com/alice_demo/my-express-api", stream: "stdout" },
    { deploymentId: dep1.id, lineNumber: 3, content: "[1.2] Detected Node.js app (package.json found)", stream: "stdout" },
    { deploymentId: dep1.id, lineNumber: 4, content: "[1.5] Running Paketo Node.js buildpack...", stream: "stdout" },
    { deploymentId: dep1.id, lineNumber: 5, content: "[2.0] Installing dependencies: npm ci", stream: "stdout" },
    { deploymentId: dep1.id, lineNumber: 6, content: "[3.4] Running build: npm run build", stream: "stdout" },
    { deploymentId: dep1.id, lineNumber: 7, content: "[3.8] Build succeeded", stream: "stdout" },
    { deploymentId: dep1.id, lineNumber: 8, content: "[4.0] Tagging image: ghcr.io/flows-user/my-express-api:a1b2c3d4e5f6", stream: "stdout" },
    { deploymentId: dep1.id, lineNumber: 9, content: "[4.2] Pushing image to GHCR...", stream: "stdout" },
    { deploymentId: dep1.id, lineNumber: 10, content: "[5.0] Image pushed successfully", stream: "stdout" },
    { deploymentId: dep1.id, lineNumber: 11, content: "[5.1] Applying K8s manifests...", stream: "stdout" },
    { deploymentId: dep1.id, lineNumber: 12, content: "[5.3] Deployment applied ?", stream: "stdout" },
    { deploymentId: dep1.id, lineNumber: 13, content: "[5.4] Service applied ?", stream: "stdout" },
    { deploymentId: dep1.id, lineNumber: 14, content: "[5.5] Ingress applied ?", stream: "stdout" },
    { deploymentId: dep1.id, lineNumber: 15, content: "[5.6] Deployment live at https://api.flows.local", stream: "stdout" },
  ];

  for (const log of buildLogEntries) {
    await db.insert(buildLogs).values(log);
  }

  logger.info(`Build logs seeded: ${buildLogEntries.length} entries`);

  // -- Audit Logs --
  await db.insert(auditLogs).values([
    {
      userId: alice.id,
      appId: app1.id,
      action: "create_app",
      details: { name: "my-express-api", repo: "alice_demo/my-express-api" },
      ipAddress: "127.0.0.1",
    },
    {
      userId: alice.id,
      appId: app1.id,
      action: "deploy",
      details: { commitSha: "a1b2c3d4e5f6", status: "live" },
      ipAddress: "127.0.0.1",
    },
    {
      userId: alice.id,
      appId: app2.id,
      action: "deploy",
      details: { commitSha: "c3d4e5f6a1b2", status: "live" },
      ipAddress: "127.0.0.1",
    },
    {
      userId: bob.id,
      appId: app3.id,
      action: "deploy",
      details: { commitSha: "d4e5f6a1b2c3", status: "deploying" },
      ipAddress: "127.0.0.1",
    },
    {
      userId: bob.id,
      appId: app3.id,
      action: "create_app",
      details: { name: "rust-worker", repo: "bob_demo/rust-worker" },
      ipAddress: "127.0.0.1",
    },
  ]);

  logger.info("Audit logs seeded: 5 entries");
  logger.info("Database seeding complete!");
  await closeConnection();
}

void seed().catch((error) => {
  logger.fatal({ err: error }, "Seeding failed");
  process.exit(1);
});
