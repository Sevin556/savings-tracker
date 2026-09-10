import { NextResponse } from "next/server";
import { deleteCalendarEvent } from "@/lib/repo";
import { getExportUserId } from "@/lib/session";

export const runtime = "nodejs";

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getExportUserId(req);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const n = Number(id);
  if (!Number.isInteger(n)) {
    return NextResponse.json({ error: "Bad id" }, { status: 400 });
  }
  await deleteCalendarEvent(userId, n);
  return NextResponse.json({ ok: true });
}
