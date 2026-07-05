import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import formbody from '@fastify/formbody';
import websocket from '@fastify/websocket';
import { config } from './lib/config.js';
import { logger } from './lib/logger.js';
import { FlowsError } from './lib/errors.js';
import authPlugin from './lib/plugins/auth.js';
import authRoutes from './routes/auth/github.js';
import appRoutes from './routes/apps/index.js';
import webhookRoutes from './routes/webhooks/github.js';
import deploymentRoutes from './routes/deployments/index.js';
import wsRoutes from './routes/ws/index.js';

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: false, // We use our own pino instance
    trustProxy: true,
    bodyLimit: 5 * 1024 * 1024, // 5MB for webhook payloads
  });

  // --- Global Plugins ----------------------------------------------------

  await app.register(cors, {
    origin: config.NODE_ENV === 'development'
      ? true
      : [`https://${config.DOMAIN}`, `https://www.${config.DOMAIN}`],
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });

  await app.register(cookie, {
    secret: config.JWT_SECRET,
    parseOptions: {},
  });

  await app.register(formbody);

  await app.register(rateLimit, {
    max: 100,
    timeWindow: '1 minute',
    errorResponseBuilder: () => ({
      statusCode: 429,
      error: 'Too Many Requests',
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Rate limit exceeded. Please slow down.',
    }),
  });

  await app.register(websocket, {
    options: {
      maxPayload: 1048576, // 1MB
    },
  });

  // --- Request Logging ---------------------------------------------------

  app.addHook('onRequest', async (request) => {
    logger.info(
      { method: request.method, url: request.url, ip: request.ip },
      `→ ${request.method} ${request.url}`,
    );
  });

  app.addHook('onResponse', async (request, reply) => {
    logger.info(
      {
        method: request.method,
        url: request.url,
        statusCode: reply.statusCode,
        responseTime: Math.round(reply.elapsedTime),
      },
      `← ${request.method} ${request.url} ${reply.statusCode} (${Math.round(reply.elapsedTime)}ms)`,
    );
  });

  // --- Global Error Handler ----------------------------------------------

  app.setErrorHandler((error, _request, reply) => {
    // Handle our custom errors
    if (error instanceof FlowsError) {
      logger.warn(
        { code: error.code, statusCode: error.statusCode, details: error.details },
        error.message,
      );

      return reply.status(error.statusCode).send({
        statusCode: error.statusCode,
        error: error.name,
        code: error.code,
        message: error.message,
        details: error.details,
      });
    }

    const validationError =
      typeof error === 'object' && error !== null && 'validation' in error
        ? error
        : undefined;

    if (validationError) {
      return reply.status(400).send({
        statusCode: 400,
        error: 'ValidationError',
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed',
        details: validationError.validation,
      });
    }

    const statusCode =
      typeof error === 'object' && error !== null && 'statusCode' in error
        ? error.statusCode
        : undefined;

    const message =
      error instanceof Error
        ? error.message
        : 'An unexpected error occurred';

    // Handle rate limit errors
    if (statusCode === 429) {
      return reply.status(429).send({
        statusCode: 429,
        error: 'TooManyRequests',
        code: 'RATE_LIMIT_EXCEEDED',
        message,
      });
    }

    // Unknown errors
    logger.error({ err: error }, 'Unhandled error');

    return reply.status(500).send({
      statusCode: 500,
      error: 'InternalServerError',
      code: 'INTERNAL_ERROR',
      message: config.NODE_ENV === 'development' ? message : 'An unexpected error occurred',
    });
  });

  // --- Health Check ------------------------------------------------------

  app.get('/health', async () => ({
    status: 'ok',
    timestamp: new Date().toISOString(),
    version: '0.1.0',
    uptime: process.uptime(),
  }));

  app.get('/api/health', async () => ({
    status: 'ok',
    timestamp: new Date().toISOString(),
    version: '0.1.0',
    uptime: process.uptime(),
  }));

  // --- Auth Plugin -------------------------------------------------------
  await app.register(authPlugin);

  // --- Auth Routes (D4 - GitHub OAuth) -----------------------------------
  await app.register(authRoutes);

  // --- App Routes (D4 - App CRUD) ----------------------------------------
  await app.register(appRoutes);

  // --- Webhook Routes (D5 - GitHub Webhook Receiver) ---------------------
  await app.register(webhookRoutes);

  // --- Deployment Routes (D7 - Deploy Management) -------------------------
  await app.register(deploymentRoutes);

  // --- WebSocket Routes (D9 - Real-time Streaming) ------------------------
  await app.register(wsRoutes);

  // --- Future Routes -----------------------------------------------------
  // - /api/metrics/*       (D10 - Metrics proxy)

  return app;
}
