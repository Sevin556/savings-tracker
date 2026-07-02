// Ad-hoc read access to the portfolio DB — no dev server needed.
// Usage:
//   node scripts/query.mjs                       # dumps all trades
//   node scripts/query.mjs "SELECT * FROM securities"
//   node scripts/query.mjs "SELECT symbol, SUM(quantity) q FROM trades t JOIN securities s ON s.id=t.security_id GROUP BY symbol"
// Honors DATABASE_URL / DATABASE_AUTH_TOKEN (Turso) if set, else the local file.

import { createClient } from "@libsql/client";
import path from "node:path";

const sql =
  process.argv.slice(2).join(" ").trim() ||
  "SELECT t.*, s.symbol FROM trades t JOIN securities s ON s.id = t.security_id ORDER BY t.trade_datetime";

const url =
  process.env.DATABASE_URL?.trim() ||
  `file:${path.join(process.cwd(), "data", "portfolio.db")}`;

const db = createClient({ url, authToken: process.env.DATABASE_AUTH_TOKEN });

try {
  const res = await db.execute(sql);
  console.log(JSON.stringify(res.rows, null, 2));
  console.error(`\n${res.rows.length} row(s).`);
} catch (err) {
  console.error("Query failed:", err instanceof Error ? err.message : err);
  process.exit(1);
}
