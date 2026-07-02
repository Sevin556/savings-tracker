import { NextResponse } from "next/server";
import { z } from "zod";
import { adjustTradesForSplits, computePosition } from "@/lib/costBasis";
import {
  getSecurityBySymbol,
  getSplitsForSymbol,
  getTradesForSymbol,
  insertTrade,
  updateTrade,
} from "@/lib/repo";
import { getUserId } from "@/lib/session";

export const runtime = "nodejs";

const schema = z.object({ quantity: z.coerce.number().positive() });

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ symbol: string }> }
) {
  const userId = await getUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { symbol: raw } = await params;
  const symbol = decodeURIComponent(raw).toUpperCase();

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid quantity" }, { status: 400 });
  }
  const target = parsed.data.quantity;

  const trades = await getTradesForSymbol(userId, symbol);
  if (trades.length === 0) {
    return NextResponse.json({ error: "Unknown symbol" }, { status: 404 });
  }
  const splits = await getSplitsForSymbol(userId, symbol);
  const pos = computePosition(
    adjustTradesForSplits(
      trades,
      splits.map((s) => ({ exDate: s.exDate, factor: s.factor }))
    )
  );

  if (Math.abs(target - pos.currentQty) < 1e-9) {
    return NextResponse.json({ ok: true, unchanged: true });
  }

  // Simple case: a single trade and no splits — just edit that trade's quantity.
  if (trades.length === 1 && splits.length === 0) {
    const t = trades[0];
    await updateTrade(userId, t.id, {
      side: t.side,
      quantity: target,
      price: t.price,
      commission: t.commission,
      tradeDatetime: t.tradeDatetime,
      notes: t.notes,
    });
    return NextResponse.json({ ok: true });
  }

  // General case: append a reconciliation trade at the current average cost so
  // the holding becomes `target` shares without inventing P/L or moving the
  // average. (For an actual stock split, use the split tool instead.)
  if (pos.currentAvgCost == null) {
    return NextResponse.json(
      { error: "Cannot adjust a position with no cost basis" },
      { status: 400 }
    );
  }
  const sec = await getSecurityBySymbol(userId, symbol);
  if (!sec) return NextResponse.json({ error: "Unknown symbol" }, { status: 404 });

  const diff = target - pos.currentQty;
  await insertTrade(userId, {
    securityId: sec.id,
    side: diff > 0 ? "BUY" : "SELL",
    quantity: Math.abs(diff),
    price: pos.currentAvgCost,
    currency: pos.currency || sec.currency,
    commission: 0,
    tradeDatetime: new Date().toISOString().slice(0, 19),
    source: "adjustment",
    notes: "quantity reconcile",
  });
  return NextResponse.json({ ok: true });
}
