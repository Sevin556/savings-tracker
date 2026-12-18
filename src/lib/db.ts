import { createClient, type Client, type InStatement } from "@libsql/client";
import fs from "node:fs";
import path from "node:path";

// Column bodies shared between the fresh-DB schema and the rebuild migration so
// the two can never drift.
const SECURITIES_COLS = `
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  symbol TEXT NOT NULL,
  name TEXT,
  currency TEXT NOT NULL DEFAULT 'USD',
  currency_override TEXT,
  asset_class TEXT,
  exchange TEXT,
  price_symbol TEXT,
  last_price REAL,
  last_price_at TEXT,
  prev_close REAL,
  is_option INTEGER NOT NULL DEFAULT 0,
  multiplier REAL,
  underlying TEXT,
  strike REAL,
  expiry TEXT,
  opt_right TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, symbol)
`;

const TRADES_COLS = `
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  security_id INTEGER NOT NULL,
  side TEXT NOT NULL CHECK (side IN ('BUY','SELL')),
  quantity REAL NOT NULL,
  price REAL NOT NULL,
  currency TEXT NOT NULL,
  commission REAL NOT NULL DEFAULT 0,
  trade_datetime TEXT NOT NULL,
  ibkr_exec_id TEXT,
  source TEXT NOT NULL DEFAULT 'manual',
  notes TEXT,
  batch_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, ibkr_exec_id)
`;

const SPLITS_COLS = `
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  security_id INTEGER NOT NULL,
  ex_date TEXT NOT NULL,
  factor REAL NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
`;

const BATCHES_COLS = `
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  filename TEXT,
  imported_at TEXT NOT NULL DEFAULT (datetime('now')),
  added INTEGER NOT NULL DEFAULT 0,
  skipped INTEGER NOT NULL DEFAULT 0,
  duplicates INTEGER NOT NULL DEFAULT 0
`;

const SETTINGS_COLS = `
  user_id TEXT NOT NULL,
  key TEXT NOT NULL,
  value TEXT,
  PRIMARY KEY (user_id, key)
`;

const SNAPSHOTS_COLS = `
  user_id TEXT NOT NULL,
  date TEXT NOT NULL,
  ts TEXT NOT NULL,
  market_value_eur REAL,
  invested_eur REAL,
  unrealized_eur REAL,
  realized_eur REAL,
  market_value_usd REAL,
  PRIMARY KEY (user_id, date)
`;

const CALENDAR_COLS = `
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  event_date TEXT NOT NULL,
  title TEXT NOT NULL,
  category TEXT,
  symbol TEXT,
  notes TEXT,
  source TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
`;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS securities (${SECURITIES_COLS});
CREATE TABLE IF NOT EXISTS import_batches (${BATCHES_COLS});
CREATE TABLE IF NOT EXISTS trades (${TRADES_COLS});
CREATE TABLE IF NOT EXISTS fx_rates (
  base TEXT NOT NULL,
  quote TEXT NOT NULL,
  rate REAL NOT NULL,
  as_of_date TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (base, quote)
);
CREATE TABLE IF NOT EXISTS settings (${SETTINGS_COLS});
CREATE TABLE IF NOT EXISTS splits (${SPLITS_COLS});
CREATE TABLE IF NOT EXISTS snapshots (${SNAPSHOTS_COLS});
CREATE TABLE IF NOT EXISTS calendar_events (${CALENDAR_COLS});

CREATE INDEX IF NOT EXISTS idx_trades_security ON trades(security_id);
CREATE INDEX IF NOT EXISTS idx_splits_security ON splits(security_id);
CREATE INDEX IF NOT EXISTS idx_trades_datetime ON trades(trade_datetime);
CREATE INDEX IF NOT EXISTS idx_calendar_user_date ON calendar_events(user_id, event_date);
`;

// Idempotent column additions for DBs created before these columns existed.
const COLUMN_MIGRATIONS = [
  "ALTER TABLE securities ADD COLUMN currency_override TEXT",
  "ALTER TABLE securities ADD COLUMN prev_close REAL",
  "ALTER TABLE securities ADD COLUMN multiplier REAL",
  "ALTER TABLE securities ADD COLUMN is_option INTEGER NOT NULL DEFAULT 0",
  "ALTER TABLE securities ADD COLUMN underlying TEXT",
  "ALTER TABLE securities ADD COLUMN strike REAL",
  "ALTER TABLE securities ADD COLUMN expiry TEXT",
  "ALTER TABLE securities ADD COLUMN opt_right TEXT",
];

/** Rebuild each per-user table, moving existing rows under `legacy`. */
function multiUserRebuild(legacy: string): InStatement[] {
  const rebuild = (
    table: string,
    cols: string,
    columnList: string,
    selectList: string
  ): InStatement[] => {
    const tmp = `_${table}_mig`;
    return [
      `CREATE TABLE ${tmp} (${cols})`,
      { sql: `INSERT INTO ${tmp} (${columnList}) SELECT ${selectList} FROM ${table}`, args: [legacy] },
      `DROP TABLE ${table}`,
      `ALTER TABLE ${tmp} RENAME TO ${table}`,
    ];
  };
  return [
    // trades first: the old trades has REFERENCES securities ON DELETE CASCADE,
    // so dropping the old securities before trades is rebuilt would wipe trades.
    // securities is therefore rebuilt LAST (see below).
    ...rebuild(
      "trades",
      TRADES_COLS,
      "id,user_id,security_id,side,quantity,price,currency,commission,trade_datetime,ibkr_exec_id,source,notes,batch_id,created_at",
      "id,?,security_id,side,quantity,price,currency,commission,trade_datetime,ibkr_exec_id,source,notes,batch_id,created_at"
    ),
    ...rebuild(
      "splits",
      SPLITS_COLS,
      "id,user_id,security_id,ex_date,factor,note,created_at",
      "id,?,security_id,ex_date,factor,note,created_at"
    ),
    ...rebuild(
      "import_batches",
      BATCHES_COLS,
      "id,user_id,filename,imported_at,added,skipped,duplicates",
      "id,?,filename,imported_at,added,skipped,duplicates"
    ),
    ...rebuild(
      "settings",
      SETTINGS_COLS,
      "user_id,key,value",
      "?,key,value"
    ),
    ...rebuild(
      "snapshots",
      SNAPSHOTS_COLS,
      "user_id,date,ts,market_value_eur,invested_eur,unrealized_eur,realized_eur,market_value_usd",
      "?,date,ts,market_value_eur,invested_eur,unrealized_eur,realized_eur,market_value_usd"
    ),
    // securities LAST — its only child (old trades) is already gone by now.
    ...rebuild(
      "securities",
      SECURITIES_COLS,
      "id,user_id,symbol,name,currency,asset_class,exchange,price_symbol,last_price,last_price_at,prev_close,is_option,multiplier,underlying,strike,expiry,opt_right,created_at,updated_at",
      "id,?,symbol,name,currency,asset_class,exchange,price_symbol,last_price,last_price_at,prev_close,COALESCE(is_option,0),multiplier,underlying,strike,expiry,opt_right,created_at,updated_at"
    ),
    "CREATE INDEX IF NOT EXISTS idx_securities_user ON securities(user_id)",
    "CREATE INDEX IF NOT EXISTS idx_trades_user ON trades(user_id)",
    "CREATE INDEX IF NOT EXISTS idx_trades_security ON trades(security_id)",
    "CREATE INDEX IF NOT EXISTS idx_splits_security ON splits(security_id)",
    "CREATE INDEX IF NOT EXISTS idx_trades_datetime ON trades(trade_datetime)",
  ];
}

async function migrate(client: Client): Promise<void> {
  // 1) Idempotent column adds (pre-option DBs) so the rebuild SELECT can read them.
  for (const sql of COLUMN_MIGRATIONS) {
    try {
      await client.execute(sql);
    } catch {
      // column already exists — ignore
    }
  }

  // 2) Multi-user migration: if `securities` has no user_id it's an old
  //    single-user DB — rebuild every per-user table with user_id + per-user
  //    uniqueness, moving existing rows under LEGACY_USER_ID. Transactional.
  const info = await client.execute("PRAGMA table_info(securities)");
  const hasUserId = info.rows.some((r) => (r as Record<string, unknown>).name === "user_id");
  if (!hasUserId) {
    const legacy = process.env.LEGACY_USER_ID || "local-dev";
    // Prevent the old trades→securities FK from cascade-deleting during rebuild.
    try {
      await client.execute("PRAGMA foreign_keys = OFF");
    } catch {
      // ignore; the rebuild order also avoids the cascade
    }
    await client.batch(multiUserRebuild(legacy), "write");
  }

  // user_id indexes (created here so they land after the column exists — for
  // both fresh DBs and just-migrated ones).
  await client.execute("CREATE INDEX IF NOT EXISTS idx_securities_user ON securities(user_id)");
  await client.execute("CREATE INDEX IF NOT EXISTS idx_trades_user ON trades(user_id)");
}

type Cached = { client: Client; ready: Promise<void> };

// Cache across hot reloads in dev.
const globalForDb = globalThis as unknown as { __portfolioDb?: Cached };

function buildClient(): Client {
  const url = process.env.DATABASE_URL?.trim();
  if (url) {
    return createClient({ url, authToken: process.env.DATABASE_AUTH_TOKEN });
  }
  const dir = path.join(process.cwd(), "data");
  fs.mkdirSync(dir, { recursive: true });
  return createClient({ url: `file:${path.join(dir, "portfolio.db")}` });
}

function getCached(): Cached {
  if (!globalForDb.__portfolioDb) {
    const client = buildClient();
    const ready = client.executeMultiple(SCHEMA).then(() => migrate(client));
    globalForDb.__portfolioDb = { client, ready };
  }
  return globalForDb.__portfolioDb;
}

/** Returns the libSQL client with the schema guaranteed to exist. */
export async function getDb(): Promise<Client> {
  const cached = getCached();
  await cached.ready;
  return cached.client;
}
