import { env } from "cloudflare:workers";
import { claudeCost } from "@pronunciation-trainer/core";
import { describe, expect, it } from "vitest";
import { handle } from "../src/app";
import { createDurableSpendMeter, type ClaudeUsage } from "../src/claude-spend";
import { createAnthropicLlm, type JsonRequest } from "../src/llm";
import { asOwner, baseDeps, content, get } from "./helpers";

const tokens = { input: 1_000_000, cacheWrite: 0, cacheRead: 0, output: 0 };
const zero = { calls: 0, usd: 0 };

describe("ClaudeSpendCounter (Durable Object)", () => {
  it("adds up by purpose, starts each month from zero and remembers when it began", async () => {
    let now = new Date("2026-12-23T10:00:00Z");
    const meter = createDurableSpendMeter(env.CLAUDE_SPEND, () => now);
    expect(await meter.read()).toMatchObject({ month: "2026-12", usd: 0, since: null });

    const sonnet = { model: "claude-sonnet-5-5", tokens };
    await Promise.all([
      meter.add({ purpose: "conversation", ...sonnet }),
      meter.add({ purpose: "conversation", ...sonnet }),
      meter.add({ purpose: "tips", ...sonnet }),
    ]);
    const december = {
      month: "2026-12",
      usd: 6,
      since: "2026-12-23",
      purposes: { conversation: { calls: 2, usd: 4 }, tips: { calls: 1, usd: 2 }, scenarios: zero, passages: zero, grammar: zero, range: zero, phrases: zero, register: zero, guessing: zero, translation: zero, comprehension: zero, audit: zero },
    };
    expect(await meter.read()).toEqual(december);

    const res = await handle(get("/claude/spend", asOwner()), { ...baseDeps, spend: meter });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(december);

    now = new Date("2027-01-01T00:00:00Z");
    expect(await meter.read()).toMatchObject({ month: "2027-01", usd: 0, since: "2026-12-23" });
  }, 20_000);

  it("refuses a model without a price", async () => {
    const meter = createDurableSpendMeter(env.CLAUDE_SPEND);
    await expect(meter.add({ purpose: "tips", model: "claude-unknown", tokens })).rejects.toThrow("no price");
  });
});

describe("the prompts", () => {
  it("each use a model with a known price", () => {
    const { partnerPrompt, tipPrompt, scenarioPrompt, freshPrompt, registerPrompt, guessPrompt, auditPrompts } = content;
    for (const { model } of [partnerPrompt, tipPrompt, scenarioPrompt, freshPrompt, registerPrompt, guessPrompt, ...Object.values(auditPrompts)]) expect(claudeCost(model, tokens), model).not.toBeNull();
  });
});

describe("GET /claude/spend", () => {
  it("is 403 for anyone else, 503 without a counter and 502 when it fails", async () => {
    expect((await handle(get("/claude/spend"), baseDeps)).status).toBe(403);
    expect((await handle(get("/claude/spend", asOwner()), baseDeps)).status).toBe(503);
    const broken = { add: async () => {}, read: async () => Promise.reject(new Error("down")) };
    expect((await handle(get("/claude/spend", asOwner()), { ...baseDeps, spend: broken })).status).toBe(502);
  });
});

describe("createAnthropicLlm", () => {
  const request: JsonRequest = { purpose: "tips", model: "claude-haiku-5-5", system: "s", prompt: "p", schema: {}, maxTokens: 100 };
  function llm(stop_reason: string, text: string) {
    const seen: ClaudeUsage[] = [];
    const message = {
      id: "msg_1", type: "message", role: "assistant", model: "claude-haiku-5-5", stop_reason, stop_sequence: null,
      content: [{ type: "text", text }],
      usage: { input_tokens: 700, output_tokens: 90, cache_creation_input_tokens: null, cache_read_input_tokens: 20 },
    };
    const fetchFn = (async () => Response.json(message)) as unknown as typeof fetch;
    return { seen, llm: createAnthropicLlm({ apiKey: "test", onUsage: (u) => seen.push(u), fetchFn }) };
  }
  const usage = { purpose: "tips", model: "claude-haiku-5-5", tokens: { input: 700, cacheWrite: 0, cacheRead: 20, output: 90 } };

  it("reports the tokens of an answer with its purpose", async () => {
    const { llm: claude, seen } = llm("end_turn", '{"a":1}');
    expect(await claude.json(request)).toEqual({ a: 1 });
    expect(seen).toEqual([usage]);
  });

  it("reports them for an unusable answer too, since it is billed", async () => {
    const cut = llm("max_tokens", '{"a":');
    await expect(cut.llm.json(request)).rejects.toThrow("unusable");
    expect(cut.seen).toEqual([usage]);
    const refused = llm("refusal", "");
    await expect(refused.llm.json(request)).rejects.toThrow("refused");
    expect(refused.seen).toEqual([usage]);
  });
});
