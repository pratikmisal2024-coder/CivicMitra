import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLogger } from '../common/logger.js';
import { getConfig } from '../config/env.js';
import { createDatabaseManager } from './connection.js';
import { runMigrations } from './migrations.js';

async function main(): Promise<void> {
  const config = getConfig();
  const logger = createLogger({
    level: config.logLevel,
    service: config.appName,
    pretty: config.nodeEnv === 'development',
  });

  if (!config.database.url) {
    logger.error('DATABASE_URL is required to run migrations.');
    process.exitCode = 1;
    return;
  }

  const database = createDatabaseManager({
    config: config.database,
    logger,
  });

  try {
    const status = await database.initialize();
    if (status.status !== 'connected') {
      logger.error('Unable to connect to database for migrations', { status });
      process.exitCode = 1;
      return;
    }

    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    const migrationsDir = path.join(currentDir, 'migrations');
    const result = await runMigrations({ database, migrationsDir, logger });
    logger.info('Migration run completed', {
      appliedCount: result.applied.length,
      skippedCount: result.skipped.length,
    });
  } finally {
    await database.close();
  }
}

void main().catch((error: unknown) => {
  console.error('Migration runner failed:', error);
  process.exitCode = 1;
});
