import {
  pgTable,
  uuid,
  varchar,
  integer,
  text,
  timestamp,
  jsonb,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

// --- Users Table ----------------------------------------------

export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    githubId: integer("github_id").notNull().unique(),
    username: varchar("username", { length: 255 }).notNull(),
    email: varchar("email", { length: 255 }),
    avatarUrl: varchar("avatar_url", { length: 512 }),
    githubToken: text("github_token"), // encrypted
    displayName: varchar("display_name", { length: 255 }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    githubIdIdx: uniqueIndex("users_github_id_idx").on(table.githubId),
    emailIdx: index("users_email_idx").on(table.email),
  }),
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;

// --- Apps Table -----------------------------------------------

export type AppStatus = "active" | "paused" | "deleted";

export const apps = pgTable(
  "apps",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 128 }).notNull(),
    repoFullName: varchar("repo_full_name", { length: 255 }).notNull(),
    repoUrl: varchar("repo_url", { length: 512 }).notNull(),
    branch: varchar("branch", { length: 255 }).notNull().default("main"),
    webhookId: integer("webhook_id"),
    webhookSecret: text("webhook_secret"), // plain text for HMAC verification
    subdomain: varchar("subdomain", { length: 128 }).notNull(),
    envVars: jsonb("env_vars").default({}), // encrypted at the service layer
    status: varchar("status", { length: 32 }).notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    userIdIdx: index("apps_user_id_idx").on(table.userId),
    subdomainIdx: uniqueIndex("apps_subdomain_idx").on(table.subdomain),
    nameUserIdx: uniqueIndex("apps_name_user_idx").on(table.userId, table.name),
    repoIdx: index("apps_repo_idx").on(table.repoFullName),
  }),
);

export type App = typeof apps.$inferSelect;
export type NewApp = typeof apps.$inferInsert;

// --- Deployments Table -----------------------------------------

export type DeploymentStatus =
  | "queued"
  | "building"
  | "pushing"
  | "deploying"
  | "live"
  | "failed"
  | "rolled_back";

export const deployments = pgTable(
  "deployments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    appId: uuid("app_id")
      .notNull()
      .references(() => apps.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    commitSha: varchar("commit_sha", { length: 64 }).notNull(),
    commitMessage: text("commit_message"),
    branch: varchar("branch", { length: 255 }).notNull(),
    imageUri: varchar("image_uri", { length: 512 }),
    status: varchar("status", { length: 32 }).notNull().default("queued"),
    buildDurationMs: integer("build_duration_ms"),
    deployDurationMs: integer("deploy_duration_ms"),
    errorMessage: text("error_message"),
    k8sManifest: jsonb("k8s_manifest"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => ({
    appCreatedIdx: index("deployments_app_created_idx").on(table.appId, table.createdAt.desc()),
    statusIdx: index("deployments_status_idx").on(table.status),
  }),
);

export type Deployment = typeof deployments.$inferSelect;
export type NewDeployment = typeof deployments.$inferInsert;

// --- Build Logs Table -----------------------------------------

export const buildLogs = pgTable(
  "build_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    deploymentId: uuid("deployment_id")
      .notNull()
      .references(() => deployments.id, { onDelete: "cascade" }),
    lineNumber: integer("line_number").notNull(),
    content: text("content").notNull(),
    stream: varchar("stream", { length: 16 }).notNull().default("stdout"), // stdout | stderr
    timestamp: timestamp("timestamp", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    deploymentLineIdx: index("build_logs_deploy_line_idx").on(table.deploymentId, table.lineNumber),
  }),
);

export type BuildLog = typeof buildLogs.$inferSelect;
export type NewBuildLog = typeof buildLogs.$inferInsert;

// --- Audit Logs Table -----------------------------------------

export type AuditAction =
  | "deploy"
  | "rollback"
  | "create_app"
  | "delete_app"
  | "pause_app"
  | "update_env"
  | "login"
  | "logout";

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    appId: uuid("app_id"),
    action: varchar("action", { length: 64 }).notNull(),
    details: jsonb("details"),
    ipAddress: varchar("ip_address", { length: 45 }),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    userCreatedIdx: index("audit_logs_user_created_idx").on(table.userId, table.createdAt.desc()),
    actionIdx: index("audit_logs_action_idx").on(table.action),
  }),
);

export type AuditLog = typeof auditLogs.$inferSelect;
export type NewAuditLog = typeof auditLogs.$inferInsert;
