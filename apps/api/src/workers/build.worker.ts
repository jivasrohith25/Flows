import { config } from '../lib/config.js';
import { logger } from '../lib/logger.js';

async function main() {
  logger.info('');
  logger.info('+------------------------------------------+');
  logger.info('¦        Flows Build Worker Started        ¦');
  logger.info('+------------------------------------------+');
  logger.info('');
  logger.info(`  ??  Concurrency: ${config.BUILD_CONCURRENCY}`);
  logger.info(`  ??  Timeout:     ${config.BUILD_TIMEOUT_MS}ms`);
  logger.info('  ?? Queue:       build-queue');
  logger.info('');
  logger.warn('Build worker implementation is planned for Deliverable 6.');

  const shutdown = async (signal: NodeJS.Signals) => {
    logger.info(`Received ${signal}, shutting down worker gracefully...`);
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((error) => {
  logger.fatal({ err: error }, 'Failed to start build worker');
  process.exit(1);
});
