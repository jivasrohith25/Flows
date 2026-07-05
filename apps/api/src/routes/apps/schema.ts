/**
 * Zod schemas for App CRUD request validation.
 */

import { z } from 'zod';

// ─── Params ────────────────────────────────────────────────────────

export const appIdParams = z.object({
  id: z.string().uuid('App ID must be a valid UUID'),
});

// ─── Create ────────────────────────────────────────────────────────

export const createAppSchema = z.object({
  name: z
    .string()
    .min(1, 'App name is required')
    .max(128, 'App name must be 128 characters or fewer')
    .regex(
      /^[a-z0-9-]+$/,
      'App name may only contain lowercase letters, numbers, and hyphens',
    ),
  repoFullName: z
    .string()
    .min(1, 'Repository name is required')
    .max(255, 'Repository name too long')
    .regex(
      /^[\w.-]+\/[\w.-]+$/,
      'Must be in format "owner/repo"',
    ),
  branch: z
    .string()
    .min(1, 'Branch is required')
    .max(255, 'Branch name too long')
    .default('main'),
  subdomain: z
    .string()
    .min(1, 'Subdomain is required')
    .max(128, 'Subdomain too long')
    .regex(
      /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/,
      'Subdomain may only contain lowercase letters, numbers, and hyphens (no leading/trailing hyphen)',
    ),
  envVars: z
    .record(z.string(), z.string())
    .default({}),
});

export type CreateAppInput = z.infer<typeof createAppSchema>;

// ─── Update ────────────────────────────────────────────────────────

export const updateAppSchema = z.object({
  name: z
    .string()
    .min(1)
    .max(128)
    .regex(/^[a-z0-9-]+$/, 'App name may only contain lowercase letters, numbers, and hyphens')
    .optional(),
  branch: z
    .string()
    .min(1)
    .max(255)
    .optional(),
  subdomain: z
    .string()
    .min(1)
    .max(128)
    .regex(
      /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/,
      'Subdomain may only contain lowercase letters, numbers, and hyphens',
    )
    .optional(),
  envVars: z.record(z.string(), z.string()).optional(),
  status: z.enum(['active', 'paused']).optional(),
});

export type UpdateAppInput = z.infer<typeof updateAppSchema>;

// ─── List Query ────────────────────────────────────────────────────

export const listAppsSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(['active', 'paused', 'deleted']).optional(),
});
