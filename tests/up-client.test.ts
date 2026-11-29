import { describe, expect, it } from "vitest";
import { UpClient, UpError, backoff } from "@/lib/up/client";
import { fakeUp } from "./fixtures";

const noSleep = async () => {};

describe("UpClient", () => {
  it("refuses to start without a token", () => {
    expect(() => new UpClient({ token: "  " })).toThrowError(UpError);
    try { new UpClient({ token: undefined }); } catch (e) { expect((e as UpError).kind).toBe("missing-token"); }
  });

  it("sends the token as a bearer header and reads the rate limit", async () => {
    const up = fakeUp(() => ({ body: { meta: {} }, headers: { "x-ratelimit-remaining": "997" } }));
    const c = new UpClient({ token: "test-token", fetch: up.fetch });
    await c.ping();
    expect(up.calls[0].url).toBe("https://api.up.com.au/api/v1/util/ping");
    expect(up.calls[0].auth).toBe("Bearer test-token");
    expect(c.rateLimitRemaining).toBe(997);
  });

  it("turns a 401 into an invalid-token error without retrying", async () => {
    const up = fakeUp(() => ({ status: 401 }));
    const c = new UpClient({ token: "bad", fetch: up.fetch, sleep: noSleep });
    await expect(c.ping()).rejects.toMatchObject({ kind: "invalid-token" });
    expect(up.calls).toHaveLength(1);
  });

  it("backs off and retries when rate-limited, honouring Retry-After", async () => {
    const waits: number[] = [];
    let n = 0;
    const up = fakeUp(() => (n++ < 2 ? { status: 429, headers: { "retry-after": "3" } } : { body: { ok: true } }));
    const c = new UpClient({ token: "t", fetch: up.fetch, sleep: async (ms) => { waits.push(ms); } });
    await c.ping();
    expect(waits).toEqual([3000, 3000]);
  });

  it("gives up with a rate-limited error after the retries run out", async () => {
    const up = fakeUp(() => ({ status: 429 }));
    const c = new UpClient({ token: "t", fetch: up.fetch, sleep: noSleep, maxRetries: 2 });
    await expect(c.ping()).rejects.toMatchObject({ kind: "rate-limited" });
    expect(up.calls).toHaveLength(3);
  });

  it("follows links.next through every page", async () => {
    const up = fakeUp((url) => url.includes("cursor=2")
      ? { body: { data: [3], links: { next: null } } }
      : { body: { data: [1, 2], links: { next: "https://api.up.com.au/api/v1/transactions?cursor=2" } } });
    const c = new UpClient({ token: "t", fetch: up.fetch });
    const seen: number[] = [];
    await c.paginate<number>("/transactions", (items) => { seen.push(...items); });
    expect(seen).toEqual([1, 2, 3]);
  });

  it("never sends the token anywhere but api.up.com.au", async () => {
    const up = fakeUp(() => ({ body: { data: [], links: { next: "https://evil.example/steal" } } }));
    const c = new UpClient({ token: "t", fetch: up.fetch });
    await expect(c.paginate("/transactions", () => {})).rejects.toBeInstanceOf(UpError);
    expect(up.calls.every((call) => call.url.startsWith("https://api.up.com.au/"))).toBe(true);
  });

  it("backs off 1, 2, 4, 8 s, capped at 30 s", () => {
    expect([0, 1, 2, 3, 10].map(backoff)).toEqual([1000, 2000, 4000, 8000, 30000]);
  });
});
