import { describe, expect, it } from "vitest";
import type { Opening, OwnScenario, Scenario, Turn } from "@pronunciation-trainer/core";
import { createScenario, loadLibrary, nextLine, recordTalk, removeScenario } from "../src/conversation/api";

const history: Turn[] = [{ speaker: "partner", text: "Hi!" }, { speaker: "learner", text: "Hello." }];

const text = { title: "Small talk", brief: "Chat.", partner: "Jess.", opening: "Hi!" };
const builtIn: Scenario = { ...text, id: "small-talk", area: "work" };
const own: OwnScenario = { ...builtIn, id: "own-1", origin: "topic", topic: "x", createdAt: "", promptVersion: 1, model: "m", removed: false };

const plain = { openings: [], behaviour: null, interrupted: false };
const openings: Opening[] = [
  { kind: "focus", code: "RS1", title: "a" },
  { kind: "focus", code: "RP2", title: "b" },
  { kind: "grammar", code: "GR1", title: "c" },
  { kind: "phrase", code: "PV1", title: "d" },
];

describe("nextLine", () => {
  it("sends the scenario and the history, and returns the partner's line", async () => {
    let sent: { url: string; body: unknown } | null = null;
    const fn = (async (url: string | URL | Request, init?: RequestInit) => {
      sent = { url: String(url), body: JSON.parse(String(init?.body)) };
      return Response.json({ line: "How are you?" });
    }) as typeof fetch;
    expect(await nextLine("https://api.example.com", builtIn, history, plain, fn)).toEqual({ kind: "ok", body: { line: "How are you?", said: null, ended: false } });
    expect(sent).toEqual({ url: "https://api.example.com/conversation/turn", body: { scenarioId: "small-talk", history } });
  });

  it("names what the partner makes room for", async () => {
    let body: unknown;
    const fn = (async (_url: unknown, init?: RequestInit) => {
      body = JSON.parse(String(init?.body));
      return Response.json({ line: "OK." });
    }) as typeof fetch;
    await nextLine("https://api.example.com", builtIn, history, { ...plain, openings }, fn);
    expect(body).toEqual({ scenarioId: "small-talk", history, focusItems: ["RS1", "RP2"], phrases: ["PV1"], grammar: "GR1" });
  });

  it("says how the partner makes it harder, and when they cut the Learner off", async () => {
    let body: unknown;
    const fn = (async (_url: unknown, init?: RequestInit) => {
      body = JSON.parse(String(init?.body));
      return Response.json({ line: "OK." });
    }) as typeof fetch;
    await nextLine("https://api.example.com", builtIn, history, { ...plain, behaviour: "cuts-in", interrupted: true }, fn);
    expect(body).toEqual({ scenarioId: "small-talk", history, behaviour: "cuts-in", interrupted: true });
  });

  it("sends the text of a scenario Claude wrote, which the server does not have at hand", async () => {
    let body: unknown;
    const fn = (async (_url: unknown, init?: RequestInit) => {
      body = JSON.parse(String(init?.body));
      return Response.json({ line: "OK." });
    }) as typeof fetch;
    await nextLine("https://api.example.com", own, history, plain, fn);
    expect(body).toEqual({ scenario: text, history });
  });

  it("reads the Learner's new punctuation and the goodbye; an audit task asks not to have one", async () => {
    let body: unknown;
    const fn = (async (_url: unknown, init?: RequestInit) => {
      body = JSON.parse(String(init?.body));
      return Response.json({ line: "Bye!", said: "Hello!", ended: true });
    }) as typeof fetch;
    expect(await nextLine("https://api.example.com", builtIn, history, { ...plain, keepGoing: true }, fn)).toEqual({ kind: "ok", body: { line: "Bye!", said: "Hello!", ended: true } });
    expect(body).toEqual({ scenarioId: "small-talk", history, keepGoing: true });
  });

  it("reports why there is no line", async () => {
    const fn = (async () => Response.json({ error: "llm_unavailable" }, { status: 502 })) as typeof fetch;
    expect(await nextLine("https://api.example.com", builtIn, history, plain, fn)).toEqual({ kind: "error", status: 502, error: "llm_unavailable" });
  });
});

describe("the scenario library", () => {
  const view = { scenarios: [own], talkCounts: { "small-talk": 1 }, suggestionsDue: 2 };
  function fake(answer: unknown, status = 200) {
    const calls: { method: string | undefined; path: string; body: unknown }[] = [];
    const fn = (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ method: init?.method, path: new URL(String(url)).pathname, body: init?.body === undefined ? undefined : JSON.parse(String(init.body)) });
      return Response.json(answer, { status });
    }) as typeof fetch;
    return { fn, calls };
  }
  const API = "https://api.example.com";

  it("is read with GET and changed with PATCH", async () => {
    const { fn, calls } = fake(view);
    expect(await loadLibrary(API, fn)).toEqual({ kind: "ok", body: view });
    expect(await removeScenario(API, "own-1", fn)).toEqual({ kind: "ok", body: view });
    expect(calls).toEqual([
      { method: "GET", path: "/scenarios", body: undefined },
      { method: "PATCH", path: "/scenarios/own-1", body: { removed: true } },
    ]);
    expect(await loadLibrary(API, fake({}).fn)).toMatchObject({ kind: "error", error: "unreadable" });
  });

  it("creates a scenario from a topic, or says that the topic was refused", async () => {
    expect(await createScenario(API, "x", fake({ scenario: own }, 201).fn)).toEqual({ kind: "ok", body: own });
    expect(await createScenario(API, "x", fake({ error: "topic_refused" }, 422).fn)).toEqual({ kind: "error", status: 422, error: "topic_refused" });
  });

  it("notes a talk", async () => {
    const { fn, calls } = fake({ stored: true }, 201);
    expect(await recordTalk(API, "talk-1", "small-talk", ["RS1"], fn)).toBe(true);
    expect(calls[0]).toEqual({ method: "POST", path: "/scenarios/talks", body: { id: "talk-1", scenarioId: "small-talk", focusItems: ["RS1"] } });
    expect(await recordTalk(API, "talk-1", "small-talk", [], fake({}, 502).fn)).toBe(false);
  });
});
