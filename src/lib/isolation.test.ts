import { describe, expect, it } from "vitest";
import fs from "node:fs";

// Throwaway DB so this never touches real data.
const DB = "/tmp/savings-isolation-test.db";
try {
  fs.rmSync(DB, { force: true });
} catch {
  // ignore
}
process.env.DATABASE_URL = `file:${DB}`;

const {
  ensureSecurity,
  insertTrade,
  getSecurities,
  getAllTrades,
  getAllUserIds,
  getSecurityBySymbol,
  setSetting,
  getUserIdByExportToken,
  EXPORT_TOKEN_KEY,
  addCalendarEvent,
  getCalendarEvents,
  deleteCalendarEvent,
} = await import("./repo");

const A = "user-a";
const B = "user-b";

describe("per-user data isolation", () => {
  it("keeps one user's holdings invisible to another", async () => {
    // User A buys AAPL; user B buys the same symbol independently.
    const aSec = await ensureSecurity(A, { symbol: "AAPL", currency: "USD" });
    await insertTrade(A, {
      securityId: aSec,
      side: "BUY",
      quantity: 10,
      price: 100,
      currency: "USD",
      commission: 1,
      tradeDatetime: "2024-01-01T10:00:00",
      ibkrExecId: "a-1",
    });

    const bSec = await ensureSecurity(B, { symbol: "AAPL", currency: "USD" });
    await insertTrade(B, {
      securityId: bSec,
      side: "BUY",
      quantity: 5,
      price: 200,
      currency: "USD",
      commission: 1,
      tradeDatetime: "2024-02-01T10:00:00",
      ibkrExecId: "b-1",
    });

    // Per-user uniqueness: same symbol → two distinct securities.
    expect(aSec).not.toBe(bSec);

    // Each user sees only their own securities and trades.
    const aSecs = await getSecurities(A);
    const bSecs = await getSecurities(B);
    expect(aSecs).toHaveLength(1);
    expect(bSecs).toHaveLength(1);

    const aTrades = await getAllTrades(A);
    const bTrades = await getAllTrades(B);
    expect(aTrades).toHaveLength(1);
    expect(bTrades).toHaveLength(1);
    expect(aTrades[0].quantity).toBe(10);
    expect(bTrades[0].quantity).toBe(5);

    // A lookup scoped to A never returns B's row.
    const aLookup = await getSecurityBySymbol(A, "AAPL");
    expect(aLookup?.id).toBe(aSec);

    // Both users are enumerated for the cron refresh.
    const ids = await getAllUserIds();
    expect(ids).toContain(A);
    expect(ids).toContain(B);
  });

  it("dedupes trades per-user by exec id (same id, different users both insert)", async () => {
    const cSec = await ensureSecurity("user-c", { symbol: "MSFT", currency: "USD" });
    const dSec = await ensureSecurity("user-d", { symbol: "MSFT", currency: "USD" });

    const first = await insertTrade("user-c", {
      securityId: cSec,
      side: "BUY",
      quantity: 1,
      price: 10,
      currency: "USD",
      commission: 0,
      tradeDatetime: "2024-03-01T10:00:00",
      ibkrExecId: "shared-exec",
    });
    // Same exec id under a DIFFERENT user must still insert (uniqueness is per-user).
    const second = await insertTrade("user-d", {
      securityId: dSec,
      side: "BUY",
      quantity: 1,
      price: 10,
      currency: "USD",
      commission: 0,
      tradeDatetime: "2024-03-01T10:00:00",
      ibkrExecId: "shared-exec",
    });
    // Re-inserting the SAME (user, exec id) is a no-op dedupe.
    const dupe = await insertTrade("user-c", {
      securityId: cSec,
      side: "BUY",
      quantity: 99,
      price: 10,
      currency: "USD",
      commission: 0,
      tradeDatetime: "2024-03-01T10:00:00",
      ibkrExecId: "shared-exec",
    });

    expect(first).toBe(true);
    expect(second).toBe(true);
    expect(dupe).toBe(false);
  });
});

describe("export-token lookup", () => {
  it("resolves a token to its owner and rejects wrong/empty tokens", async () => {
    await setSetting(A, EXPORT_TOKEN_KEY, "token-aaa");
    await setSetting(B, EXPORT_TOKEN_KEY, "token-bbb");

    expect(await getUserIdByExportToken("token-aaa")).toBe(A);
    expect(await getUserIdByExportToken("token-bbb")).toBe(B);
    // A's token never resolves to B, and unknown/empty tokens resolve to nobody.
    expect(await getUserIdByExportToken("token-aaa")).not.toBe(B);
    expect(await getUserIdByExportToken("not-a-real-token")).toBeNull();
    expect(await getUserIdByExportToken("")).toBeNull();
  });
});

describe("calendar events", () => {
  it("keeps one user's events invisible to another, and delete is scoped", async () => {
    const aId = await addCalendarEvent(A, { eventDate: "2026-08-01", title: "A's earnings" });
    await addCalendarEvent(B, { eventDate: "2026-08-02", title: "B's FOMC", category: "fed" });

    const aEvents = await getCalendarEvents(A);
    const bEvents = await getCalendarEvents(B);
    expect(aEvents.map((e) => e.title)).toEqual(["A's earnings"]);
    expect(bEvents.map((e) => e.title)).toEqual(["B's FOMC"]);

    // B can't delete A's event by guessing its id.
    await deleteCalendarEvent(B, aId);
    expect(await getCalendarEvents(A)).toHaveLength(1);

    // A can delete their own.
    await deleteCalendarEvent(A, aId);
    expect(await getCalendarEvents(A)).toHaveLength(0);
  });
});
