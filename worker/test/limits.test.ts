import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { createDurableLimiter, dailyLimit } from "../src/limits";

describe("DailyLimits (Durable Object)", () => {
  it("allows the day's limit per endpoint, then refuses", async () => {
    const limiter = createDurableLimiter(env.LIMITS, () => new Date("2026-12-18T10:00:00Z"));
    const limit = dailyLimit("POST /state/rebuild");
    for (let i = 1; i <= limit; i++) {
      expect(await limiter.take("POST /state/rebuild")).toEqual({ allowed: true, used: i, limit });
    }
    expect(await limiter.take("POST /state/rebuild")).toEqual({ allowed: false, used: limit, limit });
    // Another endpoint has its own count.
    expect((await limiter.take("GET /session")).used).toBe(1);
    // The first call starts the whole Worker, lexicon included: about 4 s, more on a busy machine.
  }, 20_000);

  it("starts from zero on a new UTC day", async () => {
    let now = new Date("2026-12-20T23:59:00Z");
    const limiter = createDurableLimiter(env.LIMITS, () => now);
    for (let i = 0; i < dailyLimit("POST /state/rebuild"); i++) await limiter.take("POST /state/rebuild");
    expect((await limiter.take("POST /state/rebuild")).allowed).toBe(false);
    now = new Date("2026-12-21T00:00:00Z");
    expect(await limiter.take("POST /state/rebuild")).toMatchObject({ allowed: true, used: 1 });
  });
});
