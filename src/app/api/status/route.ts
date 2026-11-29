import { NextResponse } from "next/server";
import { status, testConnection, syncIfStale } from "@/lib/runner";

export const dynamic = "force-dynamic";

/** GET /api/status: sync state and counts. ?check=1 also pings Up. ?auto=1 syncs if stale. */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  if (params.get("auto") === "1") syncIfStale();
  const connection = params.get("check") === "1" ? await testConnection() : null;
  return NextResponse.json({ ...status(), connection });
}
