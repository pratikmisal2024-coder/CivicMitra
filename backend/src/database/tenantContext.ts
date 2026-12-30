import type { DatabaseClient, DatabaseManager } from './types.js';

/**
 * Executes a callback inside a PostgreSQL transaction with transaction-local
 * tenant context (`SET LOCAL`). Because `is_local = true`, PostgreSQL resets
 * `app.current_tenant_id` automatically on COMMIT or ROLLBACK, preventing
 * cross-request tenant leakage across pooled connections.
 */
export async function withTenantTransaction<T>(
  database: DatabaseManager,
  tenantId: string,
  fn: (client: DatabaseClient) => Promise<T>
): Promise<T> {
  return database.withClient(async (client) => {
    await client.query('BEGIN');
    try {
      await client.query("SELECT set_config('app.current_tenant_id', $1, true)", [tenantId]);
      await client.query("SELECT set_config('app.bypass_rls', 'off', true)");
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    }
  });
}

/**
 * Executes a callback inside a PostgreSQL transaction scoped to an authenticated
 * user's own identity (used solely to list a user's authorized memberships).
 */
export async function withUserIdentityTransaction<T>(
  database: DatabaseManager,
  userId: string,
  fn: (client: DatabaseClient) => Promise<T>
): Promise<T> {
  return database.withClient(async (client) => {
    await client.query('BEGIN');
    try {
      await client.query("SELECT set_config('app.current_user_id', $1, true)", [userId]);
      await client.query("SELECT set_config('app.bypass_rls', 'off', true)");
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    }
  });
}

/**
 * Executes a platform-level privileged operation (e.g., Platform Admin
 * onboarding or cross-tenant oversight) inside a transaction with explicit
 * RLS bypass enabled strictly for the duration of that transaction.
 */
export async function withPlatformTransaction<T>(
  database: DatabaseManager,
  fn: (client: DatabaseClient) => Promise<T>
): Promise<T> {
  return database.withClient(async (client) => {
    await client.query('BEGIN');
    try {
      await client.query("SELECT set_config('app.bypass_rls', 'on', true)");
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    }
  });
}
