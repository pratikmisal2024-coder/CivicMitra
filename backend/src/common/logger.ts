import type { LogLevel } from '../config/env.js';

export type LogContext = Record<string, unknown>;

export interface Logger {
  debug(message: string, context?: LogContext): void;
  info(message: string, context?: LogContext): void;
  warn(message: string, context?: LogContext): void;
  error(message: string, context?: LogContext): void;
  child(bindings: LogContext): Logger;
}

const LOG_PRIORITY: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 100,
};

function serializeContext(context: LogContext): LogContext {
  const output: LogContext = {};
  for (const [key, value] of Object.entries(context)) {
    if (value instanceof Error) {
      output[key] = {
        name: value.name,
        message: value.message,
        ...(value.stack ? { stack: value.stack } : {}),
      };
    } else {
      output[key] = value;
    }
  }
  return output;
}

export interface CreateLoggerOptions {
  level: LogLevel;
  service: string;
  pretty?: boolean;
  writer?: (level: Exclude<LogLevel, 'silent'>, line: string) => void;
  bindings?: LogContext;
}

export function createLogger(options: CreateLoggerOptions): Logger {
  const threshold = LOG_PRIORITY[options.level];
  const baseBindings = options.bindings ?? {};
  const writer =
    options.writer ??
    ((level, line) => {
      if (level === 'error') {
        console.error(line);
      } else if (level === 'warn') {
        console.warn(line);
      } else {
        console.log(line);
      }
    });

  const emit = (level: Exclude<LogLevel, 'silent'>, message: string, context?: LogContext) => {
    if (LOG_PRIORITY[level] < threshold) {
      return;
    }

    const merged = serializeContext({ ...baseBindings, ...(context ?? {}) });
    const entry = {
      timestamp: new Date().toISOString(),
      level,
      service: options.service,
      message,
      ...(Object.keys(merged).length > 0 ? { context: merged } : {}),
    };

    const line = options.pretty
      ? `[${entry.timestamp}] ${level.toUpperCase()} (${options.service}) ${message}${
          entry.context ? ` ${JSON.stringify(entry.context)}` : ''
        }`
      : JSON.stringify(entry);

    writer(level, line);
  };

  return {
    debug: (message, context) => emit('debug', message, context),
    info: (message, context) => emit('info', message, context),
    warn: (message, context) => emit('warn', message, context),
    error: (message, context) => emit('error', message, context),
    child: (bindings) =>
      createLogger({
        ...options,
        bindings: { ...baseBindings, ...bindings },
      }),
  };
}
