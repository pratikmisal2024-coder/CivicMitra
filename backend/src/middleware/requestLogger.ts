import type { RequestHandler } from 'express';
import type { Logger } from '../common/logger.js';

export function createRequestLogger(logger: Logger): RequestHandler {
  return (req, res, next) => {
    const startedAt = performance.now();

    res.on('finish', () => {
      const durationMs = Math.round((performance.now() - startedAt) * 100) / 100;
      const context = {
        requestId: req.requestId,
        method: req.method,
        path: req.originalUrl,
        statusCode: res.statusCode,
        durationMs,
      };

      if (res.statusCode >= 500) {
        logger.error('HTTP request completed with server error', context);
      } else if (res.statusCode >= 400) {
        logger.warn('HTTP request completed with client error', context);
      } else {
        logger.info('HTTP request completed', context);
      }
    });

    next();
  };
}
