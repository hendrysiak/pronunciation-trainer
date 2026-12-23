import { describe, expect, it } from "vitest";
import { createAuditQueue, loadAudits, sendAnswers, setThreshold, startAudit, type RecordedTask } from "../src/audit/api";

const API = "https://api.example.com";
const VIEW = { id: "a1", parts: { A: {}, B: {}, C: {} } };
const TASK: RecordedTask = {
  id: "a1-discussion",
  auditId: "a1",
  kind: "discussion",
  lines: [{ speaker: "partner", text: "Should everyone work from home?" }, { speaker: "learner", text: "I think it depends." }],
  pace: null,
  scores: null,
};

function fakeFetch(...answers: Response[]) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fn = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    const answer = answers.shift();
    if (!answer) throw new TypeError("offline");
    return answer;
  }) as typeof fetch;
  return { fn, calls, sent: () => calls.map((c) => JSON.parse(String(c.init?.body))) };
}

function memory() {
  const kept = new Map<string, string>();
  return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("audit API", () => {
  it("reads the overview and starts an audit", async () => {
    const overview = { current: null, last: null, next: { dueOn: "2026-12-23", due: true }, external: [], efSetDue: "first" };
    const { fn, calls } = fakeFetch(Response.json(overview), Response.json({ audit: VIEW }, { status: 201 }));
    expect(await loadAudits(API, fn)).toEqual({ kind: "ok", body: overview });
    expect(await startAudit(API, fn)).toEqual({ kind: "ok", body: VIEW });
    expect(calls.map((c) => [c.init?.method, c.url])).toEqual([["GET", `${API}/audit`], ["POST", `${API}/audits`]]);
  });

  it("sends the answers of one set, null for what the Learner does not know", async () => {
    const { fn, calls, sent } = fakeFetch(Response.json({ audit: VIEW }));
    await sendAnswers(API, "a1", "grammar", 2, [0, null, 3], fn);
    expect(calls[0]!.url).toBe(`${API}/audits/a1/answers`);
    expect(sent()).toEqual([{ skill: "grammar", stage: 2, answers: [0, null, 3] }]);
  });

  it("does not take an answer without an audit for one", async () => {
    expect(await startAudit(API, fakeFetch(Response.json({ ok: true })).fn)).toMatchObject({ kind: "error", error: "unreadable" });
  });

  it("takes over a threshold", async () => {
    const { fn, sent } = fakeFetch(Response.json({ settings: { thresholds: { "th-t": 80 } } }, { status: 201 }));
    expect(await setThreshold(API, "th-t", 80, fn)).toMatchObject({ kind: "ok" });
    expect(sent()).toEqual([{ code: "th-t", threshold: 80 }]);
  });
});

describe("speaking tasks waiting for their score", () => {
  it("sends the task without what only the queue needs", async () => {
    const { fn, calls, sent } = fakeFetch(Response.json({ audit: VIEW }, { status: 201 }));
    const queue = createAuditQueue(API, { storage: memory(), fetchFn: fn });
    const seen: unknown[] = [];
    queue.add(TASK, (o) => seen.push(o));
    await settle();
    expect(calls[0]!.url).toBe(`${API}/audits/a1/speaking`);
    expect(sent()).toEqual([{ kind: "discussion", lines: TASK.lines, pace: null, scores: null }]);
    expect(seen).toEqual([{ kind: "ok", body: VIEW }]);
    expect(queue.waiting()).toBe(0);
  });

  it("never gives a talk up because Claude or the server fails, also after the app was closed", async () => {
    const storage = memory();
    const down = () => Response.json({ error: "llm_unavailable" }, { status: 502 });
    const { fn } = fakeFetch(down(), down(), down(), down(), down());
    const queue = createAuditQueue(API, { storage, fetchFn: fn });
    const seen: { kind: string; kept?: boolean }[] = [];
    queue.add(TASK, (o) => seen.push(o));
    await settle();
    for (let i = 0; i < 4; i++) await queue.flush();
    expect(seen).toHaveLength(5);
    expect(seen.every((o) => o.kind === "failed" && o.kept)).toBe(true);

    const later = createAuditQueue(API, { storage, fetchFn: fakeFetch(Response.json({ audit: VIEW }, { status: 201 })).fn });
    expect(later.waiting()).toBe(1);
    await later.flush();
    expect(later.waiting()).toBe(0);
  });

  it("drops a talk its audit no longer takes, so that it does not hold up the others", async () => {
    const { fn } = fakeFetch(Response.json({ error: "audit_conflict" }, { status: 409 }), Response.json({ audit: VIEW }, { status: 201 }));
    const queue = createAuditQueue(API, { storage: memory(), fetchFn: fn });
    const seen: unknown[] = [];
    queue.add(TASK, (o) => seen.push(o));
    queue.add({ ...TASK, id: "a2-discussion", auditId: "a2" });
    await settle();
    expect(seen).toMatchObject([{ kind: "failed", kept: false }]);
    expect(queue.waiting()).toBe(0);
  });
});
