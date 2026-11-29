"use client";

// Sync status and the Sync button. On open it asks the server to sync if the data is over 15
// minutes old, then polls while a sync runs and refreshes the page when it finishes.

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Status } from "@/lib/runner";
import { relativeTime } from "@/lib/format";

export default function SyncPanel({ initial }: { initial: Status }) {
  const router = useRouter();
  const [s, setS] = useState(initial);
  const wasRunning = useRef(initial.running);

  const poll = useCallback(async (query = "") => {
    const res = await fetch("/api/status" + query, { cache: "no-store" });
    const next = (await res.json()) as Status;
    setS(next);
    if (wasRunning.current && !next.running) router.refresh();   // new data: redraw the table
    wasRunning.current = next.running;
    return next;
  }, [router]);

  // Sync on open if stale.
  useEffect(() => { void poll("?auto=1"); }, [poll]);

  // Poll every second while a sync runs.
  useEffect(() => {
    if (!s.running) return;
    const t = setInterval(() => void poll(), 1000);
    return () => clearInterval(t);
  }, [s.running, poll]);

  async function syncNow() {
    const res = await fetch("/api/sync", { method: "POST" });
    const next = (await res.json()) as Status;
    wasRunning.current = next.running;
    setS(next);
  }

  const p = s.progress;
  return (
    <div className="sync">
      {s.running ? (
        <>
          <div className="progress"><div /></div>
          <span className="note tabular">
            {p ? `${p.kind === "full" ? "Syncing history" : "Syncing"} · ${p.transactionsSeen.toLocaleString()} transactions` : "Syncing…"}
          </span>
        </>
      ) : s.lastError ? (
        <span className="error"><span className="dot err" />{s.lastError.message}</span>
      ) : (
        <span className="note"><span className="dot ok" />Synced {relativeTime(s.lastSyncAt)}</span>
      )}
      <button className="btn ghost" onClick={syncNow} disabled={s.running}>Sync now</button>
    </div>
  );
}
