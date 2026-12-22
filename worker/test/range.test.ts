import { describe, expect, it } from "vitest";
import type { RangeResponse, ScenarioLibraryView } from "@pronunciation-trainer/core";
import { handle, type Deps } from "../src/app";
import { createDataStore, RANGE } from "../src/data-store";
import { asOwner, baseDeps, catalogue, config, content, fakeLlm, get, MemoryStorage, postJson } from "./helpers";

function setup() {
  const storage = new MemoryStorage();
  const llm = fakeLlm([{ line: "And then what happened?" }]);
  let time = new Date("2027-01-04T09:00:00.000Z");
  const deps: Deps = {
    ...baseDeps,
    llm,
    data: createDataStore(storage, config.learnerId, { catalogue, sleep: async () => {}, now: () => time }),
    now: () => time,
  };
  const call = async <T = RangeResponse>(req: Request) => {
    const res = await handle(req, deps);
    return { status: res.status, body: (await res.json()) as T };
  };
  const focus = async (req: Request) => (await call(req)).body.range.focus.map((f) => f.item.code);
  return { storage, llm, call, focus, travel: (iso: string) => (time = new Date(iso)) };
}
const range = () => get("/range", asOwner());

describe("GET /range", () => {
  it("picks the first Focus Items, stores them, and does not write again when nothing changed", async () => {
    const { storage, call } = setup();
    const { status, body } = await call(range());
    expect(status).toBe(200);
    expect(body.range).toMatchObject({ pace: 2, conversation: ["RS1", "RP2"], canTakeExtra: true });
    expect(body.range.focus.map((f) => [f.item.title, f.isNew])).toEqual([
      ["Third conditional: if + had done, would have done", true],
      ["It turns out / it turned out", true],
    ]);
    const { sha } = storage.files.get(RANGE)!;
    await call(range());
    expect(storage.files.get(RANGE)!.sha).toBe(sha);
  });

  it("replaces the items a conversation carried after a week", async () => {
    const { call, focus, travel } = setup();
    await call(range());
    const talk = { id: "talk-1", scenarioId: "stand-up", focusItems: ["RS1"] };
    expect((await call(postJson("/scenarios/talks", talk))).status).toBe(201);
    expect((await call<ScenarioLibraryView>(get("/scenarios", asOwner()))).body.talkCounts).toEqual({ "stand-up": 1 });
    expect((await call(range())).body.range.conversation).toEqual(["RP2", "RS1"]);
    travel("2027-01-11T08:00:00.000Z");
    expect(await focus(range())).toEqual(["RP2", "RS2"]);
  });

  it("never replaces a stored range it cannot read", async () => {
    const { storage, call } = setup();
    storage.put(RANGE, "{ broken");
    expect((await call(range())).status).toBe(502);
    expect((await call(postJson("/range/pace", { pace: 3 }))).status).toBe(502);
    expect(storage.files.get(RANGE)!.content).toBe("{ broken");
  });

  it("is 503 without the data repo", async () => {
    expect((await handle(range(), baseDeps)).status).toBe(503);
  });
});

describe("changing the Focus Items", () => {
  it("sets the pace, takes one extra item, swaps one and marks a card as finished", async () => {
    const { call, focus } = setup();
    // Also as the very first request: the places are filled before the extra one.
    expect(await focus(postJson("/range/pace", { extra: true }))).toEqual(["RS1", "RP2", "RS2"]);
    expect(await focus(postJson("/range/pace", { extra: true }))).toHaveLength(3);
    expect(await focus(postJson("/range/swap", { code: "RP2" }))).toEqual(["RS1", "RP23", "RS2"]);
    const { body } = await call(postJson("/range/introduced", { code: "RS1" }));
    expect(body.range.focus.map((f) => f.isNew)).toEqual([false, true, true]);
    const slower = await call(postJson("/range/pace", { pace: 1 }));
    expect(slower.body.range).toMatchObject({ pace: 1, conversation: ["RS1"] });
  });

  it("is 400 for a pace out of range or an unknown item", async () => {
    const { storage, call } = setup();
    expect((await call(postJson("/range/pace", { pace: 7 }))).status).toBe(400);
    expect((await call(postJson("/range/swap", { code: "RP999" }))).status).toBe(400);
    expect((await call(postJson("/range/introduced", {}))).status).toBe(400);
    expect((await call(postJson("/scenarios/talks", { id: "talk-1", scenarioId: "stand-up", focusItems: ["RP999"] }))).status).toBe(400);
    expect(storage.files.size).toBe(0);
  });
});

describe("a conversation with Focus Items", () => {
  const scenario = content.scenarios.scenarios[0]!;
  const history = [{ speaker: "partner", text: scenario.opening }, { speaker: "learner", text: "We had an outage." }];
  const turn = (focusItems?: unknown) => postJson("/conversation/turn", { scenarioId: scenario.id, history, ...(focusItems === undefined ? {} : { focusItems }) });

  it("tells the partner to make room for them without saying them first", async () => {
    const { llm, call } = setup();
    expect(await call(turn(["RS1", "RP2"]))).toEqual({ status: 200, body: { line: "And then what happened?" } });
    const { prompt } = llm.requests[0]!;
    expect(prompt).toContain("Do not use any of them in your own line until the learner has said it");
    for (const code of ["RS1", "RP2"]) {
      const item = content.range.items.find((i) => i.code === code)!;
      expect(prompt).toContain(item.title);
      expect(prompt).toContain(item.fits);
    }
    expect(prompt).toContain("wording: turned out, turns out");
  });

  it("says nothing about them when there are none", async () => {
    const { llm, call } = setup();
    await call(turn());
    await call(turn([]));
    expect(llm.requests[1]!.prompt).toBe(llm.requests[0]!.prompt);
    expect(llm.requests[0]!.prompt).not.toContain("practising the phrases");
    expect(llm.requests[0]!.prompt).not.toContain("What the learner is practising");
  });

  it("is 400 for an unknown item, one named twice, or more than 3", async () => {
    const { llm, call } = setup();
    for (const bad of [["RP999"], ["RS1", "RS1"], ["RS1", "RS2", "RS3", "RS4"], "RS1"]) expect((await call(turn(bad))).status).toBe(400);
    expect(llm.requests).toHaveLength(0);
  });
});
