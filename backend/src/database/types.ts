export type DatabaseState = 'not_configured' | 'connected' | 'disconnected' | 'error';

export interface DatabaseStatus {
  engine: 'postgresql';
  status: DatabaseState;
  latencyMs?: number;
  message?: string;
}

export interface QueryResult<TRow = Record<string, unknown>> {
  rows: TRow[];
  rowCount: number | null;
}

export interface DatabaseClient {
  query<TRow = Record<string, unknown>>(text: string, params?: unknown[]): Promise<QueryResult<TRow>>;
  release(): void;
}

export interface PgPoolLike {
  query<TRow = Record<string, unknown>>(text: string, params?: unknown[]): Promise<QueryResult<TRow>>;
  connect(): Promise<DatabaseClient>;
  end(): Promise<void>;
}

export interface PgModuleLike {
  Pool: new (config: {
    connectionString: string;
    max: number;
    connectionTimeoutMillis: number;
    ssl?: { rejectUnauthorized: boolean };
  }) => PgPoolLike;
}

export interface DatabaseManager {
  initialize(): Promise<DatabaseStatus>;
  ping(): Promise<DatabaseStatus>;
  getStatus(): DatabaseStatus;
  getPool(): PgPoolLike;
  withClient<T>(fn: (client: DatabaseClient) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}
