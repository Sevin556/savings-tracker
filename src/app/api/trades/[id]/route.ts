import { NextResponse } from "next/server";
import { z } from "zod";
import { deleteTrade, updateTrade } from "@/lib/repo";
import { getUserId } from "@/lib/session";

export const runtime = "nodejs";

const patchSchema = z.object({
  side: z.enum(["BUY", "SELL"]),
  quantity: z.coerce.number().positive(),
  price: z.coerce.number().nonnegative(),
  commission: z.coerce.number().nonnegative().default(0),
  tradeDatetime: z.string().min(1),
  notes: z.string().max(500).optional().nullable(),
});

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
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid trade" },
      { status: 400 }
    );
  }
  await updateTrade(userId, n, parsed.data);
  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const n = Number(id);
  if (!Number.isInteger(n)) {
    return NextResponse.json({ error: "Bad id" }, { status: 400 });
  }
  await deleteTrade(userId, n);
  return NextResponse.json({ ok: true });
}
