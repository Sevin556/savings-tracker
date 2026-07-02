import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { EXPORT_TOKEN_KEY, deleteSetting, setSetting } from "@/lib/repo";
import { getUserId } from "@/lib/session";

export const runtime = "nodejs";

// Managing the export token requires a real browser session — a token cannot
// rotate or revoke itself. Hence getUserId(), not getExportUserId().

// Generate (or rotate) the caller's export token. Overwriting immediately
// invalidates the previous one.
export async function POST() {
  const userId = await getUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const token = randomBytes(32).toString("hex");
  await setSetting(userId, EXPORT_TOKEN_KEY, token);
  return NextResponse.json({ token });
}

// Revoke the caller's export token. The in-app Export button still works via the
// session.
export async function DELETE() {
  const userId = await getUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  await deleteSetting(userId, EXPORT_TOKEN_KEY);
  return NextResponse.json({ ok: true });
}
