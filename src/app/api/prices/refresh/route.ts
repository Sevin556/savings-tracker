import { NextResponse } from "next/server";
import { refreshAllUsers, refreshPrices } from "@/lib/prices";
import { getUserId } from "@/lib/session";

export const runtime = "nodejs";
export const maxDuration = 60;

function fail(err: unknown) {
  return NextResponse.json(
    { error: err instanceof Error ? err.message : "Refresh failed" },
    { status: 500 }
  );
}

// Manual refresh from the app — scopes to the signed-in user's holdings.
export async function POST() {
  const userId = await getUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    return NextResponse.json(await refreshPrices(userId));
  } catch (err) {
    return fail(err);
  }
}

// GET is for the scheduled cron. With a valid `CRON_SECRET` bearer token it
// refreshes every user's holdings; otherwise it falls back to the signed-in
// user (so a manual curl while logged in still works).
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization");
  if (secret && auth === `Bearer ${secret}`) {
    try {
      return NextResponse.json(await refreshAllUsers());
    } catch (err) {
      return fail(err);
    }
  }
  const userId = await getUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    return NextResponse.json(await refreshPrices(userId));
  } catch (err) {
    return fail(err);
  }
}
