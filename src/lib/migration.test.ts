import { describe, expect, it } from "vitest";
import fs from "node:fs";

// Runs the multi-user migration against a COPY of the real DB backup. That
// backup is gitignored (local only), so this suite is skipped in CI, where the
// file is absent.
const SRC = "data/portfolio.db.bak";

describe.skipIf(!fs.existsSync(SRC))("multi-user migration (on a copy of real data)", () => {
  it("adds user_id, preserves rows, and enables per-user uniqueness", async () => {
    const DST = "/tmp/mig-test.db";
    fs.copyFileSync(SRC, DST);
    process.env.DATABASE_URL = `file:${DST}`;
    process.env.LEGACY_USER_ID = "test-legacy";
    const { getDb } = await import("./db");
    const db = await getDb();

    const info = await db.execute("PRAGMA table_info(securities)");
    expect(info.rows.some((r) => (r as Record<string, unknown>).name === "user_id")).toBe(true);

    const trades = await db.execute("SELECT COUNT(*) c FROM trades");
    expect(Number((trades.rows[0] as Record<string, unknown>).c)).toBeGreaterThan(0);

    const users = await db.execute("SELECT DISTINCT user_id FROM trades");
    expect(users.rows.every((r) => (r as Record<string, unknown>).user_id === "test-legacy")).toBe(
      true
    );

    // A second user can hold the same symbol now (per-user uniqueness).
    await db.execute(
      "INSERT INTO securities (user_id, symbol, currency) VALUES ('other-user', 'AAPL', 'USD')"
    );
    const both = await db.execute(
      "SELECT COUNT(*) c FROM securities WHERE symbol = 'AAPL'"
    );
    expect(Number((both.rows[0] as Record<string, unknown>).c)).toBeGreaterThanOrEqual(2);
  });
});
