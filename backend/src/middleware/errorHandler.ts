import type { ErrorRequestHandler, RequestHandler } from 'express';
import { AppError, NotFoundError } from '../common/errors.js';
import type { Logger } from '../common/logger.js';
import { sendError } from '../common/response.js';

export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(new NotFoundError(`Route not found: ${req.method} ${req.originalUrl}`));
};

export function createErrorHandler(logger: Logger): ErrorRequestHandler {
  return (error: unknown, req, res, _next) => {
    if (res.headersSent) {
      return;
    }

    if (error instanceof AppError) {
      if (!error.isOperational || error.statusCode >= 500) {
        logger.error('Application error', {
          requestId: req.requestId,
          code: error.code,
          statusCode: error.statusCode,
          error,
        });
      }
      sendError(
        res,
        {
          statusCode: error.statusCode,
          code: error.code,
          message: error.message,
          details: error.details,
        },
        req.requestId
      );
      return;
    }

    // Express body-parser malformed JSON error
    if (
      error instanceof SyntaxError &&
      'status' in error &&
      (error as { status?: unknown }).status === 400
    ) {
      sendError(
        res,
        {
          statusCode: 400,
          code: 'INVALID_JSON',
          message: 'Request body contains invalid JSON.',
        },
        req.requestId
      );
      return;
    }

    logger.error('Unhandled application error', {
      requestId: req.requestId,
      method: req.method,
      path: req.originalUrl,
      error,
    });

    sendError(
      res,
      {
        statusCode: 500,
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected internal error occurred.',
      },
      req.requestId
    );
  };
}
