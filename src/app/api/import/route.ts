import { NextResponse } from "next/server";
import { importIbkrCsv } from "@/lib/import";
import { getUserId } from "@/lib/session";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const userId = await getUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file uploaded" }, { status: 400 });
  }
  const text = await file.text();
  if (!text.trim()) {
    return NextResponse.json({ error: "File is empty" }, { status: 400 });
  }
  try {
    const summary = await importIbkrCsv(userId, text, file.name);
    return NextResponse.json(summary);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Import failed" },
      { status: 500 }
    );
  }
}
