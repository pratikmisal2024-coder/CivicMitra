import express, { type Express } from 'express';
import { createBackendRuntime } from './runtime.js';

let runtimeApp: Express | null = null;
let runtimeDatabase: ReturnType<typeof createBackendRuntime>['database'] | null = null;
let dbInitPromise: Promise<void> | null = null;

function getOrCreateRuntime() {
  if (!runtimeApp || !runtimeDatabase) {
    const runtime = createBackendRuntime();
    runtimeApp = runtime.app;
    runtimeDatabase = runtime.database;
  }
  return { app: runtimeApp, database: runtimeDatabase };
}

async function ensureDatabaseReady(
  database: ReturnType<typeof createBackendRuntime>['database']
): Promise<void> {
  const status = database.getStatus().status;
  if (status === 'connected' || status === 'not_configured') {
    return;
  }

  if (!dbInitPromise) {
    dbInitPromise = database
      .initialize()
      .then(() => undefined)
      .finally(() => {
        dbInitPromise = null;
      });
  }

  await dbInitPromise;
}

const vercelApp = express();
vercelApp.disable('x-powered-by');
vercelApp.set('trust proxy', 1);

vercelApp.use((req, res, next) => {
  try {
    const { app, database } = getOrCreateRuntime();
    ensureDatabaseReady(database).then(
      () => app(req, res, next),
      (error) => next(error)
    );
  } catch (error) {
    next(error);
  }
});

export default vercelApp;
