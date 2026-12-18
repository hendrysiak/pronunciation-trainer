import type { Attempt } from "@pronunciation-trainer/core";
import { describe, expect, it } from "vitest";
import { saveAttempt, usageShare } from "../src/attempts";

const API = "https://api.example.com";
const attempt: Attempt = {
  schemaVersion: 1,
  referenceText: "Think.",
  recognizedText: "Think.",
  scores: { pronunciation: 80, accuracy: 80, fluency: 90, completeness: 100, prosody: null },
  words: [],
};
const submission = { activity: "scoring-test" as const, audioSeconds: 3.2, attempt };
const usage = { month: "2026-12", seconds: 900, limitSeconds: 18_000 };

function fakeFetch(respond: () => Response) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fn = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return respond();
  }) as typeof fetch;
  return { fn, calls };
}

describe("saveAttempt", () => {
  it("posts the Attempt as JSON with the Access cookie and returns the new usage", async () => {
    const { fn, calls } = fakeFetch(() => Response.json({ ids: ["a"], azureUsage: usage }, { status: 201 }));
    expect(await saveAttempt(API, submission, fn)).toEqual({ kind: "saved", azureUsage: usage });
    expect(calls[0]?.url).toBe("https://api.example.com/attempts");
    expect(calls[0]?.init?.method).toBe("POST");
    expect(calls[0]?.init?.credentials).toBe("include");
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({ attempts: [submission] });
  });

  it("is saved without usage when the server could not update its totals", async () => {
    const { fn } = fakeFetch(() => Response.json({ ids: ["a"], azureUsage: null }, { status: 201 }));
    expect(await saveAttempt(API, submission, fn)).toEqual({ kind: "saved", azureUsage: null });
  });

  it("reports signed out, unreachable and server errors such as the daily limit", async () => {
    expect(await saveAttempt(API, submission, fakeFetch(() => new Response(null, { status: 403 })).fn)).toEqual({
      kind: "signed-out",
    });
    const offline = fakeFetch(() => {
      throw new TypeError("Failed to fetch");
    });
    expect(await saveAttempt(API, submission, offline.fn)).toEqual({ kind: "unreachable" });
    const limited = fakeFetch(() => Response.json({ error: "daily_limit", limit: 300 }, { status: 429 }));
    expect(await saveAttempt(API, submission, limited.fn)).toEqual({ kind: "error", status: 429, error: "daily_limit" });
  });
});

describe("usageShare", () => {
  it("is the share of the allowance, capped at 1", () => {
    expect(usageShare(usage)).toBe(0.05);
    expect(usageShare({ ...usage, seconds: 20_000 })).toBe(1);
  });
});
