import { NextResponse } from "next/server";
import { z } from "zod";
import { setCurrencyOverride, updateSecurityPriceSymbol } from "@/lib/repo";
import { getUserId } from "@/lib/session";

export const runtime = "nodejs";

const schema = z.union([
  z.object({ priceSymbol: z.string().max(32).nullable() }).strict(),
  z.object({ currencyOverride: z.enum(["EUR", "USD"]).nullable() }).strict(),
]);

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const n = Number(id);
  if (!Number.isInteger(n)) {
    return NextResponse.json({ error: "Bad id" }, { status: 400 });
  }
  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid" }, { status: 400 });
  }
  if ("currencyOverride" in parsed.data) {
    const saved = await setCurrencyOverride(userId, n, parsed.data.currencyOverride);
    if (!saved) return NextResponse.json({ error: "Position unavailable" }, { status: 404 });
    return NextResponse.json({ ok: true });
  }
  const value = parsed.data.priceSymbol?.trim() || null;
  await updateSecurityPriceSymbol(userId, n, value);
  return NextResponse.json({ ok: true });
}
