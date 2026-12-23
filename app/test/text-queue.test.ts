import { describe, expect, it } from "vitest";
import type { RangeFeedback, RangeTextSubmission } from "@pronunciation-trainer/core";
import type { ApiResult } from "../src/api";
import { analyseTalk } from "../src/range/api";
import { createTextQueue, type Outcome } from "../src/text-queue";

const settle = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
};
const unavailable: ApiResult<string> = { kind: "error", status: 502, error: "llm_unavailable" };

function setup(answers: Record<string, ApiResult<string>[]>) {
  const sent: string[] = [];
  const queue = createTextQueue<{ id: string }, string>({
    key: "k",
    isText: () => true,
    send: async ({ id }) => (sent.push(id), answers[id]?.shift() ?? { kind: "ok", body: `about ${id}` }),
    storage: null,
  });
  return { queue, sent };
}

describe("watching a text in the queue", () => {
  it("tells the answer, or that the text is kept for another try", async () => {
    const { queue } = setup({ b: [{ kind: "unreachable" }] });
    const seen: Outcome<string>[] = [];
    queue.add({ id: "a" }, (o) => seen.push(o));
    await settle();
    queue.add({ id: "b" }, (o) => seen.push(o));
    await settle();
    await queue.flush();
    expect(seen).toEqual([
      { kind: "ok", body: "about a" },
      { kind: "failed", problem: { kind: "unreachable" }, kept: true },
      { kind: "ok", body: "about b" },
    ]);
  });

  it("tells it also when an earlier text could not get through", async () => {
    const { queue, sent } = setup({ a: [{ kind: "unreachable" }] });
    const seen: Outcome<string>[] = [];
    queue.add({ id: "a" });
    queue.add({ id: "b" }, (o) => seen.push(o));
    await settle();
    expect(sent).toEqual(["a"]);
    expect(seen).toEqual([{ kind: "failed", problem: { kind: "unreachable" }, kept: true }]);
  });

  it("sends a text again when it is added again while others are on their way", async () => {
    const { queue, sent } = setup({ a: [unavailable] });
    const seen: string[] = [];
    queue.add({ id: "a" }, () => queue.add({ id: "a" }, (o) => seen.push(o.kind)));
    queue.add({ id: "b" });
    await settle();
    expect(sent.sort()).toEqual(["a", "a", "b"]);
    expect(seen).toEqual(["ok"]);
  });

  it("says when a text is given up, and nothing once no one watches", async () => {
    const { queue } = setup({ a: [unavailable, unavailable, unavailable], b: [unavailable] });
    const kept: boolean[] = [];
    queue.add({ id: "a" }, (o) => o.kind === "failed" && kept.push(o.kept));
    await settle();
    await queue.flush();
    await queue.flush();
    expect(kept).toEqual([true, true, false]);
    queue.add({ id: "b" }, () => kept.push(true))();
    await settle();
    expect(kept).toHaveLength(3);
  });
});

describe("analyseTalk", () => {
  it("sends the conversation and reads the feedback", async () => {
    const talk: RangeTextSubmission = { id: "talk-0001", at: "2027-01-04T09:00:00.000Z", lines: [{ speaker: "learner", text: "Hi." }], focusItems: ["RS1"] };
    const feedback: RangeFeedback = { uses: [], tries: [], suggestions: [], phrases: [] };
    const calls: unknown[] = [];
    const fake = (answer: unknown) =>
      (async (url: string | URL | Request, init?: RequestInit) => {
        calls.push([init?.method, new URL(String(url)).pathname, JSON.parse(String(init?.body))]);
        return Response.json(answer);
      }) as typeof fetch;
    expect(await analyseTalk("https://api.example.com", talk, fake({ feedback }))).toEqual({ kind: "ok", body: feedback });
    expect(calls).toEqual([["POST", "/range/analyse", talk]]);
    expect(await analyseTalk("https://api.example.com", talk, fake({ feedback: {} }))).toMatchObject({ kind: "error", error: "unreadable" });
  });
});
