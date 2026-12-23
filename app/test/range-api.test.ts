import { describe, expect, it } from "vitest";
import { loadRange, markIntroduced, setPace, swapItem, takeExtra } from "../src/range/api";

const API = "https://api.example.com";
const view = { pace: 2, paceChange: null, focus: [], acquired: [], conversation: ["RS1"], canTakeExtra: true, take: null };

function fake(answer: unknown, status = 200) {
  const calls: { method: string | undefined; path: string; body: unknown }[] = [];
  const fn = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ method: init?.method, path: new URL(String(url)).pathname, body: init?.body === undefined ? undefined : JSON.parse(String(init.body)) });
    return Response.json(answer, { status });
  }) as typeof fetch;
  return { fn, calls };
}

describe("the Focus Items API", () => {
  it("reads the range and sends each change", async () => {
    const { fn, calls } = fake({ range: view });
    const results = [await loadRange(API, fn), await setPace(API, 3, fn), await takeExtra(API, fn), await swapItem(API, "RS1", fn), await markIntroduced(API, "RS1", fn)];
    expect(results).toEqual(results.map(() => ({ kind: "ok", body: view })));
    expect(calls).toEqual([
      { method: "GET", path: "/range", body: undefined },
      { method: "POST", path: "/range/pace", body: { pace: 3 } },
      { method: "POST", path: "/range/pace", body: { extra: true } },
      { method: "POST", path: "/range/swap", body: { code: "RS1" } },
      { method: "POST", path: "/range/introduced", body: { code: "RS1" } },
    ]);
  });

  it("reports a failure and an answer that is not a range", async () => {
    expect(await loadRange(API, fake({ error: "storage_unavailable" }, 502).fn)).toEqual({ kind: "error", status: 502, error: "storage_unavailable" });
    expect(await loadRange(API, fake({}).fn)).toMatchObject({ kind: "error", error: "unreadable" });
  });
});
