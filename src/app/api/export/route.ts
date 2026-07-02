import { NextResponse } from "next/server";
import { getPortfolioSummary } from "@/lib/portfolio";
import { getAllTrades, getSplits } from "@/lib/repo";
import { getExportUserId } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Full machine-readable snapshot for analysis: raw trades plus the computed
// portfolio (positions, averages, realized/unrealized, FIFO lots, EUR totals).
// Auth: the browser session, or an `Authorization: Bearer <token>` API token
// (generate one on the Settings page) for headless clients like Claude.
export async function GET(req: Request) {
  const userId = await getExportUserId(req);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const [summary, trades, splits] = await Promise.all([
    getPortfolioSummary(userId),
    getAllTrades(userId),
    getSplits(userId),
  ]);
  return NextResponse.json({
    generatedAt: new Date().toISOString(),
    totalsEur: summary.totalsEur,
    totalsUsd: summary.totalsUsd,
    groups: summary.groups,
    trades,
    splits,
  });
}
