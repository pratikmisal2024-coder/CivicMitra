import path from 'node:path';
import dotenv from 'dotenv';

export type NodeEnv = 'development' | 'test' | 'production';
export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'silent';
export type CookieSameSite = 'lax' | 'strict' | 'none';

export interface AppConfig {
  nodeEnv: NodeEnv;
  appName: string;
  host: string;
  port: number;
  apiPrefix: string;
  logLevel: LogLevel;
  corsAllowedOrigins: string[];
  shutdownTimeoutMs: number;
  database: {
    url: string | null;
    poolMax: number;
    connectionTimeoutMs: number;
    ssl: boolean;
  };
  auth: {
    sessionCookieName: string;
    sessionTtlHours: number;
    rememberMeTtlDays: number;
    passwordResetTtlMinutes: number;
    cookieSecure: boolean;
    cookieSameSite: CookieSameSite;
    rateLimitWindowMs: number;
    rateLimitMaxAttempts: number;
    exposeResetTokenInDev: boolean;
  };
}

export class ConfigValidationError extends Error {
  public readonly issues: string[];

  constructor(issues: string[]) {
    super(`Invalid runtime configuration:\n- ${issues.join('\n- ')}`);
    this.name = 'ConfigValidationError';
    this.issues = issues;
  }
}

const VALID_NODE_ENVS: readonly NodeEnv[] = ['development', 'test', 'production'];
const VALID_LOG_LEVELS: readonly LogLevel[] = ['debug', 'info', 'warn', 'error', 'silent'];
const VALID_SAME_SITE: readonly CookieSameSite[] = ['lax', 'strict', 'none'];

function parsePositiveInt(
  raw: string | undefined,
  defaultValue: number,
  fieldName: string,
  issues: string[],
  options: { min?: number; max?: number } = {}
): number {
  if (raw === undefined || raw.trim() === '') {
    return defaultValue;
  }

  const parsed = Number(raw);
  const min = options.min ?? 1;
  const max = options.max ?? Number.MAX_SAFE_INTEGER;

  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    issues.push(`${fieldName} must be an integer between ${min} and ${max} (received "${raw}")`);
    return defaultValue;
  }

  return parsed;
}

function parseBoolean(
  raw: string | undefined,
  defaultValue: boolean,
  fieldName: string,
  issues: string[]
): boolean {
  if (raw === undefined || raw.trim() === '') {
    return defaultValue;
  }

  const normalized = raw.trim().toLowerCase();
  if (normalized === 'true' || normalized === '1' || normalized === 'yes') {
    return true;
  }
  if (normalized === 'false' || normalized === '0' || normalized === 'no') {
    return false;
  }

  issues.push(`${fieldName} must be a boolean (true/false), received "${raw}"`);
  return defaultValue;
}

function normalizeApiPrefix(raw: string | undefined, issues: string[]): string {
  const value = (raw ?? '/api/v1').trim();
  if (value === '' || value === '/') {
    return '';
  }
  if (!value.startsWith('/')) {
    issues.push(`API_PREFIX must start with "/" (received "${value}")`);
    return '/api/v1';
  }
  return value.replace(/\/+$/, '');
}

function validateDatabaseUrl(raw: string | undefined, issues: string[]): string | null {
  if (raw === undefined || raw.trim() === '') {
    return null;
  }

  const trimmed = raw.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
      issues.push(
        `DATABASE_URL must use the postgres:// or postgresql:// protocol (received "${parsed.protocol}")`
      );
      return null;
    }
    return trimmed;
  } catch {
    issues.push('DATABASE_URL must be a valid PostgreSQL connection URL');
    return null;
  }
}

export function loadEnvFile(envFilePath?: string): void {
  const target = envFilePath ?? path.resolve(process.cwd(), '.env');
  dotenv.config({ path: target, quiet: true });
}

export function parseConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const issues: string[] = [];

  const rawNodeEnv = (env.NODE_ENV ?? 'development').trim() as NodeEnv;
  if (!VALID_NODE_ENVS.includes(rawNodeEnv)) {
    issues.push(`NODE_ENV must be one of ${VALID_NODE_ENVS.join(', ')} (received "${rawNodeEnv}")`);
  }

  const defaultLogLevel: LogLevel = rawNodeEnv === 'test' ? 'silent' : 'info';
  const rawLogLevel = (env.LOG_LEVEL ?? defaultLogLevel).trim() as LogLevel;
  if (!VALID_LOG_LEVELS.includes(rawLogLevel)) {
    issues.push(
      `LOG_LEVEL must be one of ${VALID_LOG_LEVELS.join(', ')} (received "${rawLogLevel}")`
    );
  }

  const port = parsePositiveInt(env.PORT, 4000, 'PORT', issues, { min: 0, max: 65535 });
  const shutdownTimeoutMs = parsePositiveInt(
    env.SHUTDOWN_TIMEOUT_MS,
    10_000,
    'SHUTDOWN_TIMEOUT_MS',
    issues,
    { min: 100, max: 120_000 }
  );

  const apiPrefix = normalizeApiPrefix(env.API_PREFIX, issues);
  const appName = (env.APP_NAME ?? 'civicmitra-backend').trim() || 'civicmitra-backend';
  const defaultHost = rawNodeEnv === 'production' || env.RENDER === 'true' ? '0.0.0.0' : '127.0.0.1';
  const host = (env.HOST ?? defaultHost).trim() || defaultHost;

  const rawOrigins = env.CORS_ALLOWED_ORIGINS ?? 'http://localhost:3000,http://127.0.0.1:3000';
  const corsAllowedOrigins = rawOrigins
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter((origin) => origin.length > 0);

  const databaseUrlRaw = rawNodeEnv === 'test' ? env.TEST_DATABASE_URL || env.DATABASE_URL : env.DATABASE_URL;
  const databaseUrl = validateDatabaseUrl(databaseUrlRaw, issues);
  const poolMax = parsePositiveInt(env.DB_POOL_MAX, 10, 'DB_POOL_MAX', issues, {
    min: 1,
    max: 100,
  });
  const connectionTimeoutMs = parsePositiveInt(
    env.DB_CONNECTION_TIMEOUT_MS,
    5_000,
    'DB_CONNECTION_TIMEOUT_MS',
    issues,
    { min: 250, max: 60_000 }
  );
  const ssl = parseBoolean(env.DB_SSL, false, 'DB_SSL', issues);

  const sessionCookieName = (env.SESSION_COOKIE_NAME ?? 'cm_session').trim() || 'cm_session';
  const sessionTtlHours = parsePositiveInt(env.SESSION_TTL_HOURS, 24, 'SESSION_TTL_HOURS', issues, {
    min: 1,
    max: 168,
  });
  const rememberMeTtlDays = parsePositiveInt(
    env.REMEMBER_ME_TTL_DAYS,
    30,
    'REMEMBER_ME_TTL_DAYS',
    issues,
    { min: 1, max: 90 }
  );
  const passwordResetTtlMinutes = parsePositiveInt(
    env.PASSWORD_RESET_TTL_MINUTES,
    30,
    'PASSWORD_RESET_TTL_MINUTES',
    issues,
    { min: 5, max: 1440 }
  );
  const cookieSecure = parseBoolean(
    env.SESSION_COOKIE_SECURE,
    rawNodeEnv === 'production',
    'SESSION_COOKIE_SECURE',
    issues
  );
  const rawSameSite = (env.SESSION_COOKIE_SAME_SITE ?? 'lax').trim().toLowerCase() as CookieSameSite;
  if (!VALID_SAME_SITE.includes(rawSameSite)) {
    issues.push(
      `SESSION_COOKIE_SAME_SITE must be one of ${VALID_SAME_SITE.join(', ')} (received "${rawSameSite}")`
    );
  } else if (rawSameSite === 'none' && !cookieSecure) {
    issues.push('SESSION_COOKIE_SAME_SITE="none" requires SESSION_COOKIE_SECURE=true');
  }
  const rateLimitWindowMs = parsePositiveInt(
    env.AUTH_RATE_LIMIT_WINDOW_MS,
    15 * 60 * 1000,
    'AUTH_RATE_LIMIT_WINDOW_MS',
    issues,
    { min: 1_000, max: 3_600_000 }
  );
  const rateLimitMaxAttempts = parsePositiveInt(
    env.AUTH_RATE_LIMIT_MAX_ATTEMPTS,
    15,
    'AUTH_RATE_LIMIT_MAX_ATTEMPTS',
    issues,
    { min: 1, max: 500 }
  );
  const exposeResetTokenInDev =
    rawNodeEnv !== 'production' &&
    parseBoolean(env.EXPOSE_RESET_TOKEN_IN_DEV, false, 'EXPOSE_RESET_TOKEN_IN_DEV', issues);

  if (issues.length > 0) {
    throw new ConfigValidationError(issues);
  }

  return Object.freeze({
    nodeEnv: rawNodeEnv,
    appName,
    host,
    port,
    apiPrefix,
    logLevel: rawLogLevel,
    corsAllowedOrigins,
    shutdownTimeoutMs,
    database: Object.freeze({
      url: databaseUrl,
      poolMax,
      connectionTimeoutMs,
      ssl,
    }),
    auth: Object.freeze({
      sessionCookieName,
      sessionTtlHours,
      rememberMeTtlDays,
      passwordResetTtlMinutes,
      cookieSecure,
      cookieSameSite: rawSameSite,
      rateLimitWindowMs,
      rateLimitMaxAttempts,
      exposeResetTokenInDev,
    }),
  });
}

let cachedConfig: AppConfig | null = null;

export function getConfig(options: { reload?: boolean; envFilePath?: string } = {}): AppConfig {
  if (!cachedConfig || options.reload) {
    loadEnvFile(options.envFilePath);
    cachedConfig = parseConfig(process.env);
  }
  return cachedConfig;
}
