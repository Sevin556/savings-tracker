import { NextResponse } from "next/server";
import { z } from "zod";
import { ensureSecurity, insertTrade } from "@/lib/repo";
import { getUserId } from "@/lib/session";

export const runtime = "nodejs";

const schema = z.object({
  symbol: z.string().min(1).max(32),
  side: z.enum(["BUY", "SELL"]),
  quantity: z.coerce.number().positive(),
  price: z.coerce.number().nonnegative(),
  currency: z.string().min(1).max(8),
  commission: z.coerce.number().nonnegative().default(0),
  tradeDatetime: z.string().min(1),
  notes: z.string().max(500).optional().nullable(),
});

export async function POST(req: Request) {
  const userId = await getUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid trade", issues: parsed.error.issues },
      { status: 400 }
    );
  }
  const d = parsed.data;
  const symbol = d.symbol.trim().toUpperCase();
  const currency = d.currency.trim().toUpperCase();
  const securityId = await ensureSecurity(userId, { symbol, currency });
  await insertTrade(userId, {
    securityId,
    side: d.side,
    quantity: d.quantity,
    price: d.price,
    currency,
    commission: d.commission,
    tradeDatetime: d.tradeDatetime,
    source: "manual",
    notes: d.notes ?? null,
  });
  return NextResponse.json({ ok: true });
}
