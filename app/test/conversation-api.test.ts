import { describe, expect, it } from "vitest";
import type { Turn } from "@pronunciation-trainer/core";
import { nextLine } from "../src/conversation/api";

const history: Turn[] = [{ speaker: "partner", text: "Hi!" }, { speaker: "learner", text: "Hello." }];

describe("nextLine", () => {
  it("sends the scenario and the history, and returns the partner's line", async () => {
    let sent: { url: string; body: unknown } | null = null;
    const fn = (async (url: string | URL | Request, init?: RequestInit) => {
      sent = { url: String(url), body: JSON.parse(String(init?.body)) };
      return Response.json({ line: "How are you?" });
    }) as typeof fetch;
    expect(await nextLine("https://api.example.com", "small-talk", history, fn)).toEqual({ kind: "ok", body: "How are you?" });
    expect(sent).toEqual({ url: "https://api.example.com/conversation/turn", body: { scenarioId: "small-talk", history } });
  });

  it("reports why there is no line", async () => {
    const fn = (async () => Response.json({ error: "llm_unavailable" }, { status: 502 })) as typeof fetch;
    expect(await nextLine("https://api.example.com", "small-talk", history, fn)).toEqual({ kind: "error", status: 502, error: "llm_unavailable" });
  });
});
