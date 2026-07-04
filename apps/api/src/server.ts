import { buildApp } from './app.js';
import { config } from './lib/config.js';
import { logger } from './lib/logger.js';

async function main() {
  try {
    const app = await buildApp();

    // Graceful shutdown
    const signals: NodeJS.Signals[] = ['SIGINT', 'SIGTERM'];
    for (const signal of signals) {
      process.on(signal, async () => {
        logger.info(`Received ${signal}, shutting down gracefully...`);
        await app.close();
        process.exit(0);
      });
    }

    // Handle uncaught errors
    process.on('uncaughtException', (error) => {
      logger.fatal({ err: error }, 'Uncaught exception — shutting down');
      process.exit(1);
    });

    process.on('unhandledRejection', (reason) => {
      logger.fatal({ err: reason }, 'Unhandled rejection — shutting down');
      process.exit(1);
    });

    // Start server
    await app.listen({
      port: config.API_PORT,
      host: '0.0.0.0',
    });

    logger.info('');
    logger.info('╔══════════════════════════════════════════╗');
    logger.info('║         Flows API Server Started          ║');
    logger.info('╚══════════════════════════════════════════╝');
    logger.info('');
    logger.info(`  🚀 Server:     http://localhost:${config.API_PORT}`);
    logger.info(`  🏥 Health:     http://localhost:${config.API_PORT}/health`);
    logger.info(`  🌍 Environment: ${config.NODE_ENV}`);
    logger.info(`  📋 Log Level:  ${config.LOG_LEVEL}`);
    logger.info('');
  } catch (error) {
    logger.fatal({ err: error }, 'Failed to start Flows API server');
    process.exit(1);
  }
}

main();
