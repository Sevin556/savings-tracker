// Quick CLI for the news/catalyst calendar — no dev server needed. Meant for
// Claude (or you) to jot down or look up events during a conversation.
//
// Usage:
//   node scripts/calendar.mjs add 2026-07-24 "AAPL Q3 earnings" --category earnings --symbol AAPL
//   node scripts/calendar.mjs add 2026-09-17 "FOMC rate decision" --category fed --source "https://..."
//   node scripts/calendar.mjs list                 # upcoming only (today and later)
//   node scripts/calendar.mjs list --all            # everything, including past
//   node scripts/calendar.mjs delete 5
//
// All commands take an optional --user <id> (defaults to LEGACY_USER_ID or
// "local-dev", i.e. whichever user local dev/no-Keycloak mode runs as).
// Honors DATABASE_URL / DATABASE_AUTH_TOKEN (Turso) if set, else the local file.

import { createClient } from "@libsql/client";
import path from "node:path";

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      // A boolean flag (like --all) has no following value, or is immediately
      // followed by another --flag — don't swallow that as its value.
      if (next !== undefined && !next.startsWith("--")) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      positional.push(a);
    }
  }
  return { positional, flags };
}

const [, , command, ...rest] = process.argv;
const { positional, flags } = parseArgs(rest);
const userId = flags.user || process.env.LEGACY_USER_ID || "local-dev";

const url =
  process.env.DATABASE_URL?.trim() ||
  `file:${path.join(process.cwd(), "data", "portfolio.db")}`;
const db = createClient({ url, authToken: process.env.DATABASE_AUTH_TOKEN });

// Self-sufficient: works even if the app has never run against this DB yet.
// Kept in sync with CALENDAR_COLS in src/lib/db.ts.
await db.executeMultiple(`
  CREATE TABLE IF NOT EXISTS calendar_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    event_date TEXT NOT NULL,
    title TEXT NOT NULL,
    category TEXT,
    symbol TEXT,
    notes TEXT,
    source TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_calendar_user_date ON calendar_events(user_id, event_date);
`);

function usageAndExit() {
  console.error(
    [
      "Usage:",
      '  node scripts/calendar.mjs add <YYYY-MM-DD> "<title>" [--category c] [--symbol S] [--notes "..."] [--source "..."] [--user id]',
      "  node scripts/calendar.mjs list [--all] [--user id]",
      "  node scripts/calendar.mjs delete <id> [--user id]",
    ].join("\n")
  );
  process.exit(1);
}

try {
  if (command === "add") {
    const [eventDate, title] = positional;
    if (!eventDate || !/^\d{4}-\d{2}-\d{2}$/.test(eventDate) || !title) usageAndExit();
    const res = await db.execute({
      sql: `INSERT INTO calendar_events (user_id, event_date, title, category, symbol, notes, source)
            VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      args: [
        userId,
        eventDate,
        title,
        flags.category ?? null,
        flags.symbol ? flags.symbol.toUpperCase() : null,
        flags.notes ?? null,
        flags.source ?? null,
      ],
    });
    console.log(`Added event #${res.rows[0].id} for ${userId}: ${eventDate} — ${title}`);
  } else if (command === "list") {
    const today = new Date().toISOString().slice(0, 10);
    const sql = flags.all
      ? "SELECT * FROM calendar_events WHERE user_id = ? ORDER BY event_date ASC"
      : "SELECT * FROM calendar_events WHERE user_id = ? AND event_date >= ? ORDER BY event_date ASC";
    const args = flags.all ? [userId] : [userId, today];
    const res = await db.execute({ sql, args });
    if (res.rows.length === 0) {
      console.log(`No${flags.all ? "" : " upcoming"} events for ${userId}.`);
    } else {
      for (const r of res.rows) {
        const tag = r.category ? ` [${r.category}]` : "";
        const sym = r.symbol ? ` (${r.symbol})` : "";
        console.log(`#${r.id}  ${r.event_date}  ${r.title}${tag}${sym}`);
        if (r.notes) console.log(`      ${r.notes}`);
        if (r.source) console.log(`      ${r.source}`);
      }
    }
  } else if (command === "delete") {
    const [id] = positional;
    if (!id || !Number.isInteger(Number(id))) usageAndExit();
    const res = await db.execute({
      sql: "DELETE FROM calendar_events WHERE id = ? AND user_id = ?",
      args: [Number(id), userId],
    });
    console.log(
      res.rowsAffected > 0 ? `Deleted event #${id}.` : `No event #${id} found for ${userId}.`
    );
  } else {
    usageAndExit();
  }
} catch (err) {
  console.error("Failed:", err instanceof Error ? err.message : err);
  process.exit(1);
}
