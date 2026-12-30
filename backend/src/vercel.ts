import express from 'express';
import { createBackendRuntime } from './runtime.js';

const { app, database } = createBackendRuntime();

let initPromise: Promise<void> | null = null;

async function ensureDatabaseReady(): Promise<void> {
  const status = database.getStatus().status;
  if (status === 'connected' || status === 'not_configured') {
    return;
  }

  if (!initPromise) {
    initPromise = database
      .initialize()
      .then(() => undefined)
      .finally(() => {
        initPromise = null;
      });
  }

  await initPromise;
}

const vercelApp = express();
vercelApp.disable('x-powered-by');
vercelApp.set('trust proxy', 1);

vercelApp.use((_req, _res, next) => {
  ensureDatabaseReady().then(
    () => next(),
    (error) => next(error)
  );
});

vercelApp.use(app);

export default vercelApp;
