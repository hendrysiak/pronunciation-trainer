import { describe, expect, it } from "vitest";
import type { GrammarExercise, GrammarRecord, GrammarTextRequest } from "@pronunciation-trainer/core";
import type { ApiResult } from "../src/api";
import { analyseText, judgeAnswer, loadExercises, loadGrammar, loadQuestions, submitCheck, submitGrammarPractice, submitTargetCheck } from "../src/grammar/api";
import { createGrammarQueue } from "../src/grammar/queue";

const API = "https://api.example.com";
const text = (id: string): GrammarTextRequest => ({ id, source: "conversation", lines: [{ speaker: "learner", text: "Hello." }] });
const ok: ApiResult<GrammarRecord> = { kind: "ok", body: {} as GrammarRecord };
const failed = (status: number): ApiResult<GrammarRecord> => ({ kind: "error", status, error: null });
const settle = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
};

function memory() {
  const items = new Map<string, string>();
  return { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v) };
}

function setup(answers: ApiResult<GrammarRecord>[], storage = memory()) {
  const sent: string[] = [];
  const queue = createGrammarQueue({ send: async ({ id }) => (sent.push(id), answers.shift() ?? ok), storage });
  return { queue, sent, storage };
}

describe("createGrammarQueue", () => {
  it("sends each text once, also one added meanwhile", async () => {
    const { queue, sent } = setup([]);
    queue.add(text("a"));
    queue.add(text("b"));
    await settle();
    expect(sent).toEqual(["a", "b"]);
    expect(queue.waiting()).toBe(0);
  });

  it("keeps texts while the server cannot take any, also over a restart", async () => {
    const { queue, sent, storage } = setup([{ kind: "unreachable" }, { kind: "signed-out" }, failed(429), failed(503)]);
    queue.add(text("a"));
    await settle();
    queue.add(text("b"));
    await settle();
    await queue.flush();
    await queue.flush();
    expect(sent).toEqual(["a", "a", "a", "a"]);
    const later = setup([], storage);
    expect(later.queue.waiting()).toBe(2);
    await later.queue.flush();
    expect(later.sent).toEqual(["a", "b"]);
    expect(setup([], storage).queue.waiting()).toBe(0);
  });

  it("goes on past a text that fails, and gives it up after 3 tries", async () => {
    const { queue, sent } = setup([failed(502), ok, failed(502), failed(502)]);
    queue.add(text("bad"));
    queue.add(text("good"));
    await settle();
    expect(sent).toEqual(["bad", "good"]);
    await queue.flush();
    expect(queue.waiting()).toBe(1);
    await queue.flush();
    expect(queue.waiting()).toBe(0);
  });

  it("drops a text the server refuses, and works without storage", async () => {
    const queue = createGrammarQueue({ send: async () => failed(400), storage: null });
    queue.add(text("a"));
    await settle();
    expect(queue.waiting()).toBe(0);
  });
});

describe("the grammar API", () => {
  it("reads the profile and sends the check and a text", async () => {
    const profile = { from: "2026-12-01", to: "2026-12-28", checkedAt: null, entries: [] };
    const calls: unknown[] = [];
    const fake = (answer: unknown) =>
      (async (url: string | URL | Request, init?: RequestInit) => {
        calls.push([init?.method, new URL(String(url)).pathname, init?.body && JSON.parse(String(init.body))]);
        return Response.json(answer);
      }) as typeof fetch;
    const answers = [{ question: "GR1-1", answer: "met" }];
    // From a Worker older than the app.
    const body = { profile, targets: [], parked: { consolidating: [], mastered: [], due: [] }, start: null, trend: { periods: [], total: { points: [], change: null }, items: [] } };
    expect(await loadGrammar(API, fake({ profile }))).toEqual({ kind: "ok", body });
    expect(await submitCheck(API, "check-001", answers, fake({ profile }))).toEqual({ kind: "ok", body });
    expect(await analyseText(API, text("talk-0001"), fake({ analysis: {} }))).toEqual(ok);
    expect(await loadGrammar(API, fake({}))).toMatchObject({ kind: "error", error: "unreadable" });
    expect(calls.slice(0, 3)).toEqual([
      ["GET", "/grammar", undefined],
      ["POST", "/grammar/check", { id: "check-001", answers }],
      ["POST", "/grammar/analyse", text("talk-0001")],
    ]);
  });
  it("reads exercises, a verdict and a finished session", async () => {
    const fake = (answer: unknown) => (async () => Response.json(answer)) as typeof fetch;
    const exercise = { prompt: "I have met him in 2023." } as GrammarExercise;
    const session = { id: "session-01", code: "GR1", rung: "correct" as const, answers: [] };
    expect(await loadExercises(API, "GR1", "correct", fake({ exercises: [exercise] }))).toEqual({ kind: "ok", body: [exercise] });
    expect(await loadExercises(API, "GR1", "correct", fake({ exercises: [] }))).toMatchObject({ error: "unreadable" });
    expect(await judgeAnswer(API, "GR1", exercise, "I met him.", false, fake({ verdict: { correct: true, feedback: "" } }))).toMatchObject({ kind: "ok" });
    expect(await judgeAnswer(API, "GR1", exercise, "I met him.", true, fake({ verdict: null }))).toMatchObject({ error: "unreadable" });
    expect(await submitGrammarPractice(API, session, fake({ session: {}, promotion: null, targets: [] }))).toMatchObject({ kind: "ok" });
    expect(await submitGrammarPractice(API, session, fake({}))).toMatchObject({ error: "unreadable" });
    // Free speech with too few chances to use the form has no session.
    expect(await submitGrammarPractice(API, { id: "session-01", code: "GR1", rung: "use" }, fake({ session: null, promotion: null, targets: [] }))).toMatchObject({ kind: "ok" });
  });

  it("reads questions and a Target Check, and says when an answer was spoken", async () => {
    const sent: unknown[] = [];
    const fake = (answer: unknown) => (async (_: unknown, init?: RequestInit) => (sent.push(JSON.parse(String(init?.body))), Response.json(answer))) as typeof fetch;
    const question = { pattern: "tense-prompt", instruction: "Answer.", prompt: "What have you done?" };
    expect(await loadQuestions(API, "GR1", fake({ questions: [question] }))).toEqual({ kind: "ok", body: [question] });
    expect(await loadQuestions(API, "GR1", fake({ exercises: [] }))).toMatchObject({ error: "unreadable" });
    const check = { id: "check-01", code: "GR1", answers: [] };
    expect(await submitTargetCheck(API, check, fake({ check: {}, targets: [] }))).toMatchObject({ kind: "ok" });
    expect(await submitTargetCheck(API, check, fake({ targets: [] }))).toMatchObject({ error: "unreadable" });
    const exercise = { prompt: "I have met him in 2023." } as GrammarExercise;
    await judgeAnswer(API, "GR1", exercise, "I met him", true, fake({ verdict: { correct: true, feedback: "" } }));
    await judgeAnswer(API, "GR1", exercise, "I met him", false, fake({ verdict: { correct: true, feedback: "" } }));
    expect(sent.slice(-2)).toEqual([{ code: "GR1", exercise, answer: "I met him", spoken: true }, { code: "GR1", exercise, answer: "I met him" }]);
  });
});
