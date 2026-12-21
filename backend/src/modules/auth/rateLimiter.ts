import type { Request, RequestHandler } from 'express';
import { TooManyRequestsError } from '../../common/errors.js';

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

export interface RateLimiterOptions {
  windowMs: number;
  maxAttempts: number;
  keyPrefix: string;
  keySelector?: (req: Request) => string;
}

export function createRateLimiter(options: RateLimiterOptions): RequestHandler {
  const buckets = new Map<string, RateLimitBucket>();

  const prune = (now: number) => {
    if (buckets.size < 500) return;
    for (const [key, bucket] of buckets.entries()) {
      if (bucket.resetAt <= now) {
        buckets.delete(key);
      }
    }
  };

  return (req, res, next) => {
    const now = Date.now();
    prune(now);

    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const extra = options.keySelector ? options.keySelector(req) : '';
    const key = `${options.keyPrefix}:${ip}${extra ? `:${extra}` : ''}`;

    const existing = buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }

    if (existing.count >= options.maxAttempts) {
      const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      next(
        new TooManyRequestsError(
          `Too many attempts. Please wait ${retryAfterSeconds} seconds before trying again.`
        )
      );
      return;
    }

    existing.count += 1;
    next();
  };
}
