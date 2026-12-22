import { describe, expect, it } from "vitest";
import type { FeedbackRequest } from "@pronunciation-trainer/core";
import { requestFeedback } from "../src/feedback/api";

const request: FeedbackRequest = { scope: "recording", code: "G3", attempts: [] };

describe("requestFeedback", () => {
  it("sends the recording with POST /feedback and returns the tip", async () => {
    const calls: { url: string; init: RequestInit | undefined }[] = [];
    const fn = (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return Response.json({ feedback: { tip: "Rozciągnij wargi." } }, { status: 201 });
    }) as typeof fetch;
    expect(await requestFeedback("https://api.example.com", request, fn)).toEqual({ kind: "ok", body: { tip: "Rozciągnij wargi." } });
    expect(calls[0]).toMatchObject({ url: "https://api.example.com/feedback", init: { method: "POST", credentials: "include" } });
    expect(JSON.parse(String(calls[0]!.init?.body))).toEqual(request);
  });

  it("tells sign-out, being offline, the daily limit and an unreadable answer apart", async () => {
    const answer = (res: () => Response) => requestFeedback("https://api.example.com/", request, (async () => res()) as typeof fetch);
    expect(await answer(() => new Response(null, { status: 403 }))).toEqual({ kind: "signed-out" });
    expect(await answer(() => { throw new TypeError("offline"); })).toEqual({ kind: "unreachable" });
    expect(await answer(() => Response.json({ error: "daily_limit" }, { status: 429 }))).toEqual({ kind: "error", status: 429, error: "daily_limit" });
    expect(await answer(() => Response.json({}))).toMatchObject({ kind: "error", error: "unreadable" });
  });
});
