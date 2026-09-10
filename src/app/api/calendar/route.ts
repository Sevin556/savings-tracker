import { NextResponse } from "next/server";
import { z } from "zod";
import { addCalendarEvent, getCalendarEvents } from "@/lib/repo";
import { getExportUserId } from "@/lib/session";

export const runtime = "nodejs";

const schema = z.object({
  eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
  title: z.string().min(1).max(200),
  category: z.string().max(40).optional().nullable(),
  symbol: z.string().max(32).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
  source: z.string().max(500).optional().nullable(),
});

// Accepts the same per-user `Authorization: Bearer <token>` as /api/export (see
// Settings), in addition to the browser session — so a headless client (e.g.
// Claude) can read and log calendar events against a deployed instance, not
// just in local dev.
export async function GET(req: Request) {
  const userId = await getExportUserId(req);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const events = await getCalendarEvents(userId);
  return NextResponse.json({ events });
}

export async function POST(req: Request) {
  const userId = await getExportUserId(req);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid event" },
      { status: 400 }
    );
  }
  const d = parsed.data;
  const id = await addCalendarEvent(userId, {
    eventDate: d.eventDate,
    title: d.title.trim(),
    category: d.category?.trim() || null,
    symbol: d.symbol?.trim().toUpperCase() || null,
    notes: d.notes?.trim() || null,
    source: d.source?.trim() || null,
  });
  return NextResponse.json({ ok: true, id });
}
