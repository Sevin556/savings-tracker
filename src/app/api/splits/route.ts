import { NextResponse } from "next/server";
import { z } from "zod";
import { getSecurityBySymbol, insertSplit } from "@/lib/repo";
import { getUserId } from "@/lib/session";

export const runtime = "nodejs";

const schema = z.object({
  symbol: z.string().min(1).max(32),
  exDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
  numerator: z.coerce.number().positive(),
  denominator: z.coerce.number().positive(),
  note: z.string().max(200).optional().nullable(),
});

export async function POST(req: Request) {
  const userId = await getUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid split" },
      { status: 400 }
    );
  }
  const d = parsed.data;
  const sec = await getSecurityBySymbol(userId, d.symbol.trim().toUpperCase());
  if (!sec) return NextResponse.json({ error: "Unknown symbol" }, { status: 404 });

  const factor = d.numerator / d.denominator;
  await insertSplit(userId, {
    securityId: sec.id,
    exDate: d.exDate,
    factor,
    note: d.note?.trim() || `${d.numerator}:${d.denominator} split`,
  });
  return NextResponse.json({ ok: true, factor });
}
