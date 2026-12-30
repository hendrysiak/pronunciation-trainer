import { describe, expect, it } from "vitest";
import { noTargets, type OwnScenario, type ScenarioLibraryView } from "@pronunciation-trainer/core";
import { handle, type Deps } from "../src/app";
import { createDataStore, LIBRARY } from "../src/data-store";
import { dailyLimit, DEFAULT_DAILY_LIMIT } from "../src/limits";
import { LlmError } from "../src/llm";
import { API, asOwner, baseDeps, catalogue, config, content, fakeLlm, get, MemoryStorage, postJson } from "./helpers";

const NOW = new Date("2026-12-22T09:00:00.000Z");
const written = (title: string) => ({ area: "work", title, brief: "Do it.", partner: "Tom, your manager.", opening: "So, what's up?" });
const three = { scenarios: [written("A picnic"), written("A lost bag"), written("A new office")] };

function setup(answers: unknown[] = [three]) {
  const storage = new MemoryStorage();
  const llm = fakeLlm(answers);
  let n = 0;
  const deps: Deps = {
    ...baseDeps,
    llm,
    data: createDataStore(storage, config.learnerId, { catalogue, sleep: async () => {}, now: () => NOW }),
    now: () => NOW,
    newId: () => `own-${++n}`,
  };
  const call = async <T>(req: Request) => {
    const res = await handle(req, deps);
    return { status: res.status, body: (await res.json()) as T };
  };
  return { storage, llm, deps, call };
}
const list = () => get("/scenarios", asOwner());
const suggest = () => postJson("/scenarios/suggestions", {});
const remove = (id: string) =>
  new Request(`${API}/scenarios/${id}`, { method: "PATCH", headers: asOwner({ "Content-Type": "application/json" }), body: JSON.stringify({ removed: true }) });

describe("a scenario from the Learner's own topic", () => {
  it("is written by Haiku, stored with the topic and the prompt version, and can be talked through", async () => {
    const { llm, call } = setup([{ scenarios: [written("Asking for a raise")] }, { line: "Tell me more." }]);
    const topic = "jutro mam rozmowę o podwyżce";
    const { status, body } = await call<{ scenario: OwnScenario }>(postJson("/scenarios", { topic }));
    expect(status).toBe(201);
    expect(body.scenario).toEqual({
      ...written("Asking for a raise"),
      id: "own-1",
      origin: "topic",
      topic,
      createdAt: NOW.toISOString(),
      promptVersion: content.scenarioPrompt.version,
      model: "claude-haiku-5-5",
      removed: false,
    });
    expect(llm.requests[0]!.prompt).toContain(topic);
    expect((await call<ScenarioLibraryView>(list())).body.scenarios).toEqual([body.scenario]);

    const { title, brief, partner, opening } = body.scenario;
    const history = [{ speaker: "partner", text: opening }, { speaker: "learner", text: "I'd like to talk about my salary." }];
    const turn = await call(postJson("/conversation/turn", { scenario: { title, brief, partner, opening }, history }));
    expect(turn).toEqual({ status: 200, body: { line: "Tell me more.", ended: false } });
    expect(llm.requests[1]!.prompt).toContain(partner);
  });

  it("tells a refused topic, a failed answer and a bad request apart, and stores nothing", async () => {
    const ask = (answer: unknown, topic = "x") => {
      const s = setup([answer]);
      return s.call(postJson("/scenarios", { topic })).then((r) => ({ ...r, files: s.storage.files.size }));
    };
    expect(await ask(new LlmError("refused", "x"))).toEqual({ status: 422, body: { error: "topic_refused" }, files: 0 });
    expect(await ask({ scenarios: [] })).toEqual({ status: 502, body: { error: "llm_unavailable" }, files: 0 });
    expect(await ask(three, " ")).toMatchObject({ status: 400, body: { error: "invalid_topic" } });
  });
});

describe("suggested scenarios", () => {
  it("fit the Targets and the talks held, and are topped up when one is tried or removed", async () => {
    const { deps, llm, call } = setup([three, { scenarios: [written("A picnic"), written("A broken bike")] }, { scenarios: [written("A choir")] }]);
    await deps.data!.updateState((s) => ({
      ...s,
      targets: { ...noTargets(), active: [{ code: "G11", rung: "minimal-pairs", since: NOW.toISOString(), demoted: false, sessions: [], practised: 0 }] },
    }));
    expect((await call<ScenarioLibraryView>(list())).body.suggestionsDue).toBe(3);
    const first = await call<ScenarioLibraryView>(suggest());
    expect(first.status).toBe(201);
    expect(first.body.scenarios.map((s) => [s.title, s.origin])).toEqual([["A new office", "suggestion"], ["A lost bag", "suggestion"], ["A picnic", "suggestion"]]);
    expect(llm.requests[0]!.prompt).toContain("How many: 3");
    expect(llm.requests[0]!.prompt).toContain(catalogue.items.find((i) => i.code === "G11")!.title);
    expect(llm.requests[0]!.prompt).toContain("Daily stand-up");

    // None is due: Claude is not asked.
    expect((await call(suggest())).status).toBe(200);
    expect(llm.requests).toHaveLength(1);

    await call(postJson("/scenarios/talks", { id: "talk-1", scenarioId: "own-1" }));
    const second = await call<ScenarioLibraryView>(suggest());
    expect(llm.requests[1]!.prompt).toContain("Latest conversations, newest last: A picnic");
    // "A picnic" again is dropped.
    expect(second.body.scenarios.map((s) => s.title)).toEqual(["A broken bike", "A new office", "A lost bag", "A picnic"]);

    const removed = await call<ScenarioLibraryView>(remove("own-2"));
    expect(removed.body.suggestionsDue).toBe(1);
    expect(removed.body.scenarios.map((s) => s.title)).not.toContain("A lost bag");
    await call(suggest());
    expect(llm.requests[2]!.prompt).toContain("A lost bag");
  });

  it("is 502 when Claude fails", async () => {
    expect(await setup([new LlmError("unavailable", "529")]).call(suggest())).toEqual({ status: 502, body: { error: "llm_unavailable" } });
  });
});

describe("talks", () => {
  it("counts a conversation once, for built-in scenarios too, and refuses an unknown scenario", async () => {
    const { call } = setup();
    const talk = { id: "talk-1", scenarioId: "stand-up" };
    expect((await call(postJson("/scenarios/talks", talk))).status).toBe(201);
    await call(postJson("/scenarios/talks", talk));
    expect((await call<ScenarioLibraryView>(list())).body.talkCounts).toEqual({ "stand-up": 1 });
    expect((await call(postJson("/scenarios/talks", { ...talk, id: "talk-2", scenarioId: "nope" }))).status).toBe(404);
  });
});

describe("the stored library", () => {
  it("is never replaced when it cannot be read", async () => {
    const { storage, call } = setup();
    storage.put(LIBRARY, "{ broken");
    expect((await call(list())).status).toBe(502);
    expect((await call(postJson("/scenarios/talks", { id: "talk-1", scenarioId: "stand-up" }))).status).toBe(502);
    expect(storage.files.get(LIBRARY)!.content).toBe("{ broken");
  });

  it("has daily limits on what costs a Claude call", () => {
    for (const e of ["POST /scenarios", "POST /scenarios/suggestions"]) expect(dailyLimit(e)).toBeLessThan(DEFAULT_DAILY_LIMIT);
  });
});
