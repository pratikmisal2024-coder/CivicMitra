import { createLogger } from '../common/logger.js';
import { getConfig } from '../config/env.js';
import { createDatabaseManager } from '../database/connection.js';
import { hashPassword } from '../modules/auth/crypto.js';
import { createPostgresAuthRepository } from '../modules/auth/repository.js';
import {
  normalizeEmail,
  normalizeIndianMobile,
  validatePasswordStrength,
} from '../modules/auth/validators.js';

/**
 * Secure CLI utility to provision an authorized ADMIN account.
 * Never exposes public admin registration and never stores hardcoded credentials.
 *
 * Required environment variables:
 *   DATABASE_URL, ADMIN_FULL_NAME, ADMIN_EMAIL, ADMIN_MOBILE, ADMIN_PASSWORD
 */
async function main(): Promise<void> {
  const config = getConfig();
  const logger = createLogger({
    level: config.logLevel,
    service: config.appName,
    pretty: true,
  });

  if (!config.database.url) {
    logger.error('DATABASE_URL is required to provision an administrator account.');
    process.exitCode = 1;
    return;
  }

  const fullName = (process.env.ADMIN_FULL_NAME ?? '').trim();
  const email = normalizeEmail(process.env.ADMIN_EMAIL ?? '');
  const mobileNumber = normalizeIndianMobile(process.env.ADMIN_MOBILE ?? '');
  const password = process.env.ADMIN_PASSWORD ?? '';

  const errors: string[] = [];
  if (fullName.length < 2 || fullName.length > 120) {
    errors.push('ADMIN_FULL_NAME must be 2–120 characters.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    errors.push('ADMIN_EMAIL must be a valid email address.');
  }
  if (!mobileNumber) {
    errors.push('ADMIN_MOBILE must be a valid 10-digit Indian mobile number.');
  }
  errors.push(...validatePasswordStrength(password));

  if (errors.length > 0) {
    logger.error('Admin provisioning aborted due to invalid input', { errors });
    process.exitCode = 1;
    return;
  }

  const database = createDatabaseManager({ config: config.database, logger });
  try {
    const status = await database.initialize();
    if (status.status !== 'connected') {
      logger.error('Unable to connect to PostgreSQL', { status });
      process.exitCode = 1;
      return;
    }

    const repository = createPostgresAuthRepository(database);
    const existingEmail = await repository.findUserByEmail(email);
    if (existingEmail) {
      logger.error('An account with ADMIN_EMAIL already exists.');
      process.exitCode = 1;
      return;
    }
    const existingMobile = await repository.findUserByMobile(mobileNumber!);
    if (existingMobile) {
      logger.error('An account with ADMIN_MOBILE already exists.');
      process.exitCode = 1;
      return;
    }

    const passwordHash = await hashPassword(password);
    const created = await repository.createUser({
      fullName,
      email,
      mobileNumber: mobileNumber!,
      passwordHash,
      role: 'ADMIN',
      accountStatus: 'ACTIVE',
      emailVerified: true,
      mobileVerified: true,
    });

    await repository.recordAuditLog({
      actorUserId: null,
      targetUserId: created.id,
      eventType: 'ADMIN_PROVISIONED_CLI',
      outcome: 'SUCCESS',
      metadata: { source: 'cli' },
    });

    logger.info('Administrator account provisioned successfully', {
      id: created.id,
      email: created.email,
      role: created.role,
    });
  } finally {
    await database.close();
  }
}

void main().catch((error: unknown) => {
  console.error('Admin provisioning failed:', error);
  process.exitCode = 1;
});
