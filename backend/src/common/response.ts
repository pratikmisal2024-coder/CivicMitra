import type { Response } from 'express';
import type { ErrorDetail } from './errors.js';

export interface ApiMeta {
  requestId?: string;
  timestamp: string;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta: ApiMeta;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: ErrorDetail[];
  };
  meta: ApiMeta;
}

function buildMeta(requestId?: string): ApiMeta {
  return {
    ...(requestId ? { requestId } : {}),
    timestamp: new Date().toISOString(),
  };
}

export function sendSuccess<T>(
  res: Response,
  data: T,
  statusCode = 200,
  requestId?: string
): Response<ApiSuccessResponse<T>> {
  return res.status(statusCode).json({
    success: true,
    data,
    meta: buildMeta(requestId),
  });
}

export function sendError(
  res: Response,
  payload: {
    statusCode: number;
    code: string;
    message: string;
    details?: ErrorDetail[];
  },
  requestId?: string
): Response<ApiErrorResponse> {
  return res.status(payload.statusCode).json({
    success: false,
    error: {
      code: payload.code,
      message: payload.message,
      ...(payload.details && payload.details.length > 0 ? { details: payload.details } : {}),
    },
    meta: buildMeta(requestId),
  });
}
