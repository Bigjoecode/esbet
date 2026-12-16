import "server-only";

/**
 * Postgres access.
 *
 * Production uses DATABASE_URL (any Postgres: Neon, Supabase, RDS…).
 * Set DATABASE_DRIVER=websocket to reach Neon over port 443 instead of 5432.
 * Local development without DATABASE_URL uses PGlite, an embedded Postgres
 * stored in .data/pglite, so the app runs with no database server installed.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;
export type Query = (text: string, params?: unknown[]) => Promise<{ rows: Row[] }>;

interface Db {
  query: Query;
  transaction<T>(fn: (q: Query) => Promise<T>): Promise<T>;
}

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    phone TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    balance_kobo BIGINT NOT NULL DEFAULT 0 CHECK (balance_kobo >= 0),
    failed_logins INT NOT NULL DEFAULT 0,
    locked_until BIGINT NOT NULL DEFAULT 0,
    created_at BIGINT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at BIGINT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS bets (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    placed_at BIGINT NOT NULL,
    stake_kobo BIGINT NOT NULL,
    total_odds DOUBLE PRECISION NOT NULL,
    bonus_pct INT NOT NULL,
    potential_win_kobo BIGINT NOT NULL,
    status TEXT NOT NULL,
    payout_kobo BIGINT NOT NULL DEFAULT 0,
    settled_at BIGINT,
    selections JSONB NOT NULL
  );
  CREATE INDEX IF NOT EXISTS bets_user_idx ON bets (user_id, placed_at DESC);
  CREATE INDEX IF NOT EXISTS bets_open_idx ON bets (user_id) WHERE status = 'open';
  CREATE TABLE IF NOT EXISTS transactions (
    id BIGSERIAL PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    at BIGINT NOT NULL,
    type TEXT NOT NULL,
    amount_kobo BIGINT NOT NULL,
    note TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS transactions_user_idx ON transactions (user_id, id DESC);
  ALTER TABLE users ADD COLUMN IF NOT EXISTS email TEXT;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS demo_funded BOOLEAN NOT NULL DEFAULT TRUE;
  CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    amount_kobo BIGINT NOT NULL CHECK (amount_kobo > 0),
    status TEXT NOT NULL,
    provider_id TEXT,
    bank_name TEXT,
    account_last4 TEXT,
    account_name TEXT,
    created_at BIGINT NOT NULL,
    updated_at BIGINT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS payments_user_idx ON payments (user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS payments_pending_idx ON payments (user_id) WHERE status = 'pending';
  CREATE TABLE IF NOT EXISTS feed_events (
    id TEXT PRIMARY KEY,
    league_id TEXT NOT NULL,
    start_time BIGINT NOT NULL,
    home TEXT NOT NULL,
    away TEXT NOT NULL,
    markets JSONB NOT NULL,
    updated_at BIGINT NOT NULL,
    home_score INT,
    away_score INT,
    completed BOOLEAN NOT NULL DEFAULT FALSE
  );
  CREATE INDEX IF NOT EXISTS feed_events_start_idx ON feed_events (start_time);
  ALTER TABLE users ADD COLUMN IF NOT EXISTS blocked BOOLEAN NOT NULL DEFAULT FALSE;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS freebet_kobo BIGINT NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS ref_code TEXT;
  CREATE UNIQUE INDEX IF NOT EXISTS users_ref_code_idx ON users (ref_code);
  ALTER TABLE users ADD COLUMN IF NOT EXISTS referred_by TEXT;
  CREATE INDEX IF NOT EXISTS users_referred_by_idx ON users (referred_by);
  ALTER TABLE users ADD COLUMN IF NOT EXISTS ref_rewarded BOOLEAN NOT NULL DEFAULT FALSE;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS first_deposit_at BIGINT;
  ALTER TABLE bets ADD COLUMN IF NOT EXISTS freebet BOOLEAN NOT NULL DEFAULT FALSE;
  ALTER TABLE transactions ADD COLUMN IF NOT EXISTS wallet TEXT NOT NULL DEFAULT 'cash';
  ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS marketing_opt_out BOOLEAN NOT NULL DEFAULT FALSE;
  CREATE UNIQUE INDEX IF NOT EXISTS users_verified_email_idx ON users (LOWER(email)) WHERE email_verified;
  CREATE TABLE IF NOT EXISTS email_codes (
    id BIGSERIAL PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    purpose TEXT NOT NULL,
    email TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    expires_at BIGINT NOT NULL,
    attempts INT NOT NULL DEFAULT 0,
    used BOOLEAN NOT NULL DEFAULT FALSE,
    created_at BIGINT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS email_codes_user_idx ON email_codes (user_id, purpose, id DESC);
  CREATE TABLE IF NOT EXISTS push_subscriptions (
    endpoint TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at BIGINT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS push_subscriptions_user_idx ON push_subscriptions (user_id);
  CREATE TABLE IF NOT EXISTS admin_log (
    id BIGSERIAL PRIMARY KEY,
    at BIGINT NOT NULL,
    admin_id TEXT NOT NULL,
    action TEXT NOT NULL,
    target TEXT NOT NULL,
    detail TEXT NOT NULL DEFAULT ''
  );
  CREATE TABLE IF NOT EXISTS closed_events (
    event_id TEXT PRIMARY KEY,
    label TEXT NOT NULL DEFAULT '',
    at BIGINT NOT NULL
  );
  ALTER TABLE payments ADD COLUMN IF NOT EXISTS method TEXT;
  ALTER TABLE payments ADD COLUMN IF NOT EXISTS reference TEXT;
  CREATE TABLE IF NOT EXISTS custom_events (
    id TEXT PRIMARY KEY,
    sport TEXT NOT NULL,
    league TEXT NOT NULL,
    home TEXT NOT NULL,
    away TEXT NOT NULL,
    start_time BIGINT NOT NULL,
    markets JSONB NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    results JSONB,
    home_score INT,
    away_score INT,
    settled_at BIGINT,
    created_at BIGINT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS feed_sync (
    key TEXT PRIMARY KEY,
    fetched_at BIGINT NOT NULL DEFAULT 0,
    locked_at BIGINT NOT NULL DEFAULT 0,
    info TEXT
  );
  CREATE TABLE IF NOT EXISTS casino_seeds (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    server_seed TEXT NOT NULL,
    client_seed TEXT NOT NULL DEFAULT '',
    nonce BIGINT NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS race_bets (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    race BIGINT NOT NULL,
    runner INT NOT NULL,
    runner_name TEXT NOT NULL,
    stake_kobo BIGINT NOT NULL,
    odds DOUBLE PRECISION NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    placed_at BIGINT NOT NULL,
    settled_at BIGINT
  );
  CREATE INDEX IF NOT EXISTS race_bets_open ON race_bets (status, race);
  CREATE TABLE IF NOT EXISTS whot_games (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'playing',
    stake_kobo BIGINT NOT NULL,
    payout_kobo BIGINT NOT NULL DEFAULT 0,
    multiplier DOUBLE PRECISION NOT NULL,
    server_seed_hash TEXT NOT NULL,
    client_seed TEXT NOT NULL DEFAULT '',
    nonce BIGINT NOT NULL,
    state TEXT NOT NULL,
    created_at BIGINT NOT NULL,
    updated_at BIGINT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS whot_games_active ON whot_games (user_id, status);
`;

async function connect(): Promise<Db> {
  const url = process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
  let db: Db;

  if (url) {
    // DATABASE_DRIVER=websocket reaches Neon over port 443, for hosts that block
    // outgoing Postgres connections (port 5432), such as shared cPanel hosting.
    let pool: import("pg").Pool;
    if (process.env.DATABASE_DRIVER === "websocket") {
      const neon = await import("@neondatabase/serverless");
      neon.neonConfig.webSocketConstructor = globalThis.WebSocket;
      pool = new neon.Pool({ connectionString: url, max: 3 }) as unknown as import("pg").Pool;
    } else {
      const { Pool } = await import("pg");
      pool = new Pool({ connectionString: url, max: 3 });
    }
    db = {
      query: (text, params) => pool.query(text, params),
      async transaction(fn) {
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const result = await fn((text, params) => client.query(text, params));
          await client.query("COMMIT");
          return result;
        } catch (err) {
          await client.query("ROLLBACK").catch(() => {});
          throw err;
        } finally {
          client.release();
        }
      },
    };
  } else {
    if (process.env.VERCEL) {
      throw new Error("DATABASE_URL is not set. Add a Postgres database to this project.");
    }
    const { PGlite } = await import("@electric-sql/pglite");
    const { mkdirSync } = await import("node:fs");
    mkdirSync(".data", { recursive: true });
    const lite = new PGlite(".data/pglite");
    db = {
      query: (text, params) => lite.query<Row>(text, params),
      transaction: (fn) => lite.transaction((tx) => fn((text, params) => tx.query<Row>(text, params))),
    };
  }

  for (const statement of SCHEMA.split(";").map((s) => s.trim()).filter(Boolean)) {
    await db.query(statement);
  }
  return db;
}

// one connection per server instance, shared across hot reloads in development
const globalDb = globalThis as { __esbetDb?: Promise<Db> };

function db(): Promise<Db> {
  if (!globalDb.__esbetDb) {
    globalDb.__esbetDb = connect().catch((err) => {
      globalDb.__esbetDb = undefined;
      throw err;
    });
  }
  return globalDb.__esbetDb;
}

export const query: Query = async (text, params) => (await db()).query(text, params);

export async function transaction<T>(fn: (q: Query) => Promise<T>): Promise<T> {
  return (await db()).transaction(fn);
}
