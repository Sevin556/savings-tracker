import { NextResponse } from "next/server";
import { deleteImportBatch } from "@/lib/repo";
import { getUserId } from "@/lib/session";

export const runtime = "nodejs";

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
  const removed = await deleteImportBatch(userId, n);
  return NextResponse.json({ ok: true, removed });
}
