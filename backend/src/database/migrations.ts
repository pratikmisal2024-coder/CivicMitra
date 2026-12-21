import fs from 'node:fs/promises';
import path from 'node:path';
import type { Logger } from '../common/logger.js';
import type { DatabaseManager } from './types.js';

export interface MigrationResult {
  applied: string[];
  skipped: string[];
}

const CREATE_MIGRATIONS_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  filename TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

export async function runMigrations(options: {
  database: DatabaseManager;
  migrationsDir: string;
  logger: Logger;
}): Promise<MigrationResult> {
  const { database, migrationsDir, logger } = options;

  let entries: string[] = [];
  try {
    const dirEntries = await fs.readdir(migrationsDir);
    entries = dirEntries.filter((name) => name.endsWith('.sql')).sort();
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') {
      logger.info('No migrations directory found; nothing to apply', { migrationsDir });
      return { applied: [], skipped: [] };
    }
    throw error;
  }

  return database.withClient(async (client) => {
    await client.query(CREATE_MIGRATIONS_TABLE_SQL);
    const existing = await client.query<{ filename: string }>(
      'SELECT filename FROM schema_migrations ORDER BY filename ASC'
    );
    const appliedSet = new Set(existing.rows.map((row) => row.filename));

    const applied: string[] = [];
    const skipped: string[] = [];

    for (const filename of entries) {
      if (appliedSet.has(filename)) {
        skipped.push(filename);
        continue;
      }

      const filePath = path.join(migrationsDir, filename);
      const sql = await fs.readFile(filePath, 'utf8');

      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [filename]);
        await client.query('COMMIT');
        applied.push(filename);
        logger.info('Applied database migration', { filename });
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }

    return { applied, skipped };
  });
}
