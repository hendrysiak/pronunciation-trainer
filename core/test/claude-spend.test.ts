import { describe, expect, it } from "vitest";
import { claudeCost, claudeSpend } from "../src/index";

const tokens = { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 };

describe("claudeCost", () => {
  it("prices each kind of token", () => {
    expect(claudeCost("claude-haiku-5-5", { ...tokens, input: 10_000, output: 2_000 })).toBeCloseTo(0.002, 10);
    expect(claudeCost("claude-sonnet-5-5", { input: 1_000, cacheWrite: 1_000, cacheRead: 1_000, output: 1_000 })).toBeCloseTo(0.0146, 10);
  });

  it("uses Haiku's higher price for a prompt over 100,000 tokens, cached ones included", () => {
    expect(claudeCost("claude-haiku-5-5", { ...tokens, input: 100_000 })).toBeCloseTo(0.01, 10);
    expect(claudeCost("claude-haiku-5-5", { ...tokens, input: 50_000, cacheRead: 60_000 })).toBeCloseTo(0.028, 10);
  });

  it("is null for an unknown model", () => {
    expect(claudeCost("claude-unknown", tokens)).toBeNull();
    expect(claudeCost("toString", tokens)).toBeNull();
  });
});

describe("claudeSpend", () => {
  it("adds up the purposes and fills the missing ones with zero", () => {
    const spend = claudeSpend(new Date("2026-12-23T10:00:00Z"), { conversation: { calls: 2, usd: 0.5 }, tips: { calls: 1, usd: 0.25 } }, "2026-12-23");
    expect(spend).toEqual({
      month: "2026-12",
      usd: 0.75,
      since: "2026-12-23",
      purposes: {
        conversation: { calls: 2, usd: 0.5 },
        tips: { calls: 1, usd: 0.25 },
        scenarios: { calls: 0, usd: 0 },
        passages: { calls: 0, usd: 0 },
        grammar: { calls: 0, usd: 0 },
        range: { calls: 0, usd: 0 },
        phrases: { calls: 0, usd: 0 },
        register: { calls: 0, usd: 0 },
        guessing: { calls: 0, usd: 0 },
        translation: { calls: 0, usd: 0 },
        comprehension: { calls: 0, usd: 0 },
        audit: { calls: 0, usd: 0 },
      },
    });
  });
});
