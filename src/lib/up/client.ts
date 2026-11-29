// Talks to Up's API. Server-side only: the token never reaches the browser, and requests only
// ever go to api.up.com.au. Errors are turned into a small set of kinds the UI can explain.

import type { Page } from "./types";

export const UP_BASE = "https://api.up.com.au/api/v1";

export type UpErrorKind = "missing-token" | "invalid-token" | "rate-limited" | "network" | "server";

export class UpError extends Error {
  constructor(public kind: UpErrorKind, message: string, public status?: number) {
    super(message);
    this.name = "UpError";
  }
}

type Fetch = typeof fetch;
type Sleep = (ms: number) => Promise<void>;

export interface UpClientOptions {
  token: string | undefined;
  fetch?: Fetch;
  sleep?: Sleep;
  /** Retries for rate limits and server errors before giving up. */
  maxRetries?: number;
}

const realSleep: Sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class UpClient {
  private token: string;
  private fetch: Fetch;
  private sleep: Sleep;
  private maxRetries: number;
  /** Last `x-ratelimit-remaining` Up reported (Up allows roughly 1,000 requests per window). */
  rateLimitRemaining: number | null = null;

  constructor(opts: UpClientOptions) {
    const token = opts.token?.trim();
    if (!token) throw new UpError("missing-token", "No Up token. Add UP_API_TOKEN to .env.");
    this.token = token;
    this.fetch = opts.fetch ?? fetch;
    this.sleep = opts.sleep ?? realSleep;
    this.maxRetries = opts.maxRetries ?? 4;
  }

  /** GET a path (e.g. "/accounts") or a full `links.next` URL from Up. */
  async get<T>(pathOrUrl: string): Promise<T> {
    const url = pathOrUrl.startsWith("http") ? pathOrUrl : UP_BASE + pathOrUrl;
    if (!url.startsWith(UP_BASE)) throw new UpError("server", "Refusing to send the token outside api.up.com.au");

    for (let attempt = 0; ; attempt++) {
      let res: Response;
      try {
        res = await this.fetch(url, { headers: { Authorization: `Bearer ${this.token}`, Accept: "application/json" } });
      } catch {
        if (attempt < this.maxRetries) { await this.sleep(backoff(attempt)); continue; }
        throw new UpError("network", "Couldn't reach Up. Check your internet connection.");
      }

      const remaining = res.headers.get("x-ratelimit-remaining");
      if (remaining !== null) this.rateLimitRemaining = Number(remaining);

      if (res.ok) return (await res.json()) as T;
      if (res.status === 401) throw new UpError("invalid-token", "Up rejected this token. It may be wrong or revoked.", 401);
      if ((res.status === 429 || res.status >= 500) && attempt < this.maxRetries) {
        const retryAfter = Number(res.headers.get("retry-after"));
        await this.sleep(retryAfter > 0 ? retryAfter * 1000 : backoff(attempt));
        continue;
      }
      if (res.status === 429) throw new UpError("rate-limited", "Up is rate-limiting requests. Try again in a few minutes.", 429);
      throw new UpError("server", `Up returned an error (${res.status}).`, res.status);
    }
  }

  /** Follows `links.next` through every page, handing each page's items to `onPage`. */
  async paginate<T>(path: string, onPage: (items: T[]) => void | Promise<void>): Promise<void> {
    let next: string | null = path;
    while (next) {
      const page: Page<T> = await this.get<Page<T>>(next);
      await onPage(page.data);
      next = page.links?.next ?? null;
    }
  }

  async ping(): Promise<void> {
    await this.get("/util/ping");
  }
}

/** 1 s, 2 s, 4 s, 8 s… capped at 30 s. */
export function backoff(attempt: number): number {
  return Math.min(30_000, 1000 * 2 ** attempt);
}
