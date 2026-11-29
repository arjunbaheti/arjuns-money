import { NextResponse } from "next/server";
import { startSync, status } from "@/lib/runner";

export const dynamic = "force-dynamic";

/** POST /api/sync: start a sync now (no-op if one is running). */
export async function POST() {
  const started = startSync();
  return NextResponse.json({ started, ...status() });
}
