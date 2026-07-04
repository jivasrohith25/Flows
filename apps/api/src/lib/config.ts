import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

const envSchema = z.object({
  // Database
  DATABASE_URL: z.string().url().default('postgresql://flows:flows_dev@localhost:5432/flows'),

  // Redis
  REDIS_URL: z.string().default('redis://localhost:6379'),

  // GitHub OAuth
  GITHUB_CLIENT_ID: z.string().min(1, 'GITHUB_CLIENT_ID is required'),
  GITHUB_CLIENT_SECRET: z.string().min(1, 'GITHUB_CLIENT_SECRET is required'),
  GITHUB_CALLBACK_URL: z
    .string()
    .url()
    .default('http://localhost:3001/api/auth/github/callback'),

  // GHCR
  GHCR_TOKEN: z.string().min(1, 'GHCR_TOKEN is required'),
  GHCR_OWNER: z.string().min(1, 'GHCR_OWNER is required'),

  // JWT
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('24h'),

  // Encryption
  ENCRYPTION_KEY: z.string().min(64, 'ENCRYPTION_KEY must be 64 hex characters'),

  // Domain
  DOMAIN: z.string().default('flows.localhost'),

  // Cloudflare (optional)
  CLOUDFLARE_API_TOKEN: z.string().optional().default(''),
  CLOUDFLARE_TUNNEL_TOKEN: z.string().optional().default(''),

  // Kubernetes
  KUBECONFIG: z.string().optional().default(''),
  K8S_CONTEXT: z.string().optional().default(''),

  // Webhook
  WEBHOOK_URL: z.string().optional().default(''),

  // Build
  BUILD_CONCURRENCY: z.coerce.number().int().min(1).max(10).default(2),
  BUILD_TIMEOUT_MS: z.coerce.number().int().min(60000).default(300000),

  // Monitoring (optional)
  PROMETHEUS_URL: z.string().optional().default('http://localhost:9090'),
  GRAFANA_URL: z.string().optional().default('http://localhost:3000'),
  LOKI_URL: z.string().optional().default('http://localhost:3100'),

  // Server
  API_PORT: z.coerce.number().int().default(3001),
  WEB_PORT: z.coerce.number().int().default(5173),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  LOG_LEVEL: z
    .enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal'])
    .default('info'),
});

export type Env = z.infer<typeof envSchema>;

function loadConfig(): Env {
  const result = envSchema.safeParse(process.env);

  if (!result.success) {
    const formatted = result.error.format();
    const missing: string[] = [];

    for (const [key, value] of Object.entries(formatted)) {
      if (key === '_errors') continue;
      const errors = (value as { _errors: string[] })._errors;
      if (errors.length > 0) {
        missing.push(`  ✗ ${key}: ${errors.join(', ')}`);
      }
    }

    console.error('\n╔══════════════════════════════════════════╗');
    console.error('║  Flows — Environment Configuration Error  ║');
    console.error('╚══════════════════════════════════════════╝\n');
    console.error('The following environment variables have issues:\n');
    console.error(missing.join('\n'));
    console.error('\n💡 Run `flows setup` to generate your .env file');
    console.error('📖 See .env.example for all required variables\n');
    process.exit(1);
  }

  return result.data;
}

export const config = loadConfig();
