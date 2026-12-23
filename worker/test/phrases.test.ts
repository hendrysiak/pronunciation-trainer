import { describe, expect, it } from "vitest";
import type { PhraseCheckResponse, PhrasesResponse, RangeResponse } from "@pronunciation-trainer/core";
import { handle, type Deps } from "../src/app";
import { createDataStore, PHRASES } from "../src/data-store";
import { LlmError } from "../src/llm";
import { asOwner, baseDeps, catalogue, config, fakeLlm, get, MemoryStorage, postJson } from "./helpers";

const DAY = new Date("2026-12-23T09:00:00.000Z");
const RIGHT = { code: "PV1", result: "correct", corrected: "", feedback: "" };

function setup(answers: unknown[] = [RIGHT]) {
  const storage = new MemoryStorage();
  const llm = fakeLlm(answers);
  const data = createDataStore(storage, config.learnerId, { catalogue, sleep: async () => {}, now: () => DAY });
  const deps: Deps = { ...baseDeps, llm, data, now: () => DAY };
  const send = async <T>(path: string, body?: unknown) => {
    const res = await handle(body === undefined ? get(path, asOwner()) : postJson(path, body), deps);
    return { status: res.status, body: (await res.json()) as T };
  };
  return { storage, llm, send };
}
const check = (over: object = {}) => ({ id: "review-0001", code: "PV1", sentence: "I figured out why the build fails", hinted: false, ...over });

describe("/phrases", () => {
  it("starts empty, without a file", async () => {
    const { storage, send } = setup();
    expect(await send("/phrases")).toEqual({ status: 200, body: { phrases: { learnerId: "learner-1", schemaVersion: 1, sets: [], cards: {} } } });
    expect(storage.files.has(PHRASES)).toBe(false);
  });

  it("takes a set once, and any number of extra ones", async () => {
    const { send } = setup();
    await send("/phrases/sets", { code: "PS1" });
    await send("/phrases/sets", { code: "PS1" });
    const { status, body } = await send<PhrasesResponse>("/phrases/sets", { code: "PS7" });
    expect(status).toBe(201);
    expect(body.phrases.sets.map((s) => s.code)).toEqual(["PS1", "PS7"]);
    expect(await send("/phrases/sets", { code: "PS999" })).toMatchObject({ status: 400, body: { error: "invalid_set" } });
  });

  it("does not make the items of a set Focus Items", async () => {
    const { send } = setup();
    const before = await send<RangeResponse>("/range");
    await send("/phrases/sets", { code: "PS1" });
    await send("/phrases/check", check());
    expect(await send<RangeResponse>("/range")).toEqual(before);
  });

  it("never writes over a file that does not read", async () => {
    const { storage, send } = setup();
    await storage.write(PHRASES, "{ broken", null);
    expect(await send("/phrases/sets", { code: "PS1" })).toMatchObject({ status: 502 });
    expect(storage.files.get(PHRASES)!.content).toBe("{ broken");
  });
});

describe("POST /phrases/check", () => {
  it("asks Claude about the item and sets when it comes back", async () => {
    const { llm, send } = setup();
    await send("/phrases/sets", { code: "PS1" });
    const { status, body } = await send<PhraseCheckResponse>("/phrases/check", check());
    expect(status).toBe(201);
    expect(body.check).toEqual({ result: "correct", corrected: "", feedback: "" });
    expect(body.phrases.cards.PV1).toMatchObject({ reps: 1, lastReview: "review-0001" });
    expect(body.phrases.cards.PV1!.interval).toBeGreaterThan(1);
    expect(llm.requests).toHaveLength(1);
    expect(llm.requests[0]).toMatchObject({ purpose: "phrases" });
    expect(llm.requests[0]!.prompt).toContain("PV1, figure out");
    expect(llm.requests[0]!.prompt).toContain('"I figured out why the build fails"');
  });

  it("counts a review sent again once", async () => {
    const { storage, send } = setup([RIGHT, { ...RIGHT, result: "missing", feedback: "Inny zwrot." }]);
    await send("/phrases/sets", { code: "PS1" });
    await send("/phrases/check", check());
    const stored = storage.files.get(PHRASES)!.content;
    await send("/phrases/check", check());
    expect(storage.files.get(PHRASES)!.content).toBe(stored);
  });

  it("does not ask Claude when the phrase was not remembered", async () => {
    const { llm, send } = setup();
    await send("/phrases/sets", { code: "PS1" });
    const { body } = await send<PhraseCheckResponse>("/phrases/check", check({ sentence: "" }));
    expect(body.check.result).toBe("missing");
    expect(body.phrases.cards.PV1).toMatchObject({ due: "2026-12-24", interval: 1 });
    expect(llm.requests).toHaveLength(0);
  });

  it.each([
    ["names an unknown item", { ...RIGHT, code: "PV999" }],
    ["is about another item", { ...RIGHT, code: "PV2" }],
    ["does not come", new LlmError("unavailable", "529")],
  ])("changes nothing when Claude's answer %s", async (_, answer) => {
    const { storage, send } = setup([answer]);
    await send("/phrases/sets", { code: "PS1" });
    const before = storage.files.get(PHRASES)!.content;
    expect(await send("/phrases/check", check())).toMatchObject({ status: 502, body: { error: "llm_unavailable" } });
    expect(storage.files.get(PHRASES)!.content).toBe(before);
  });

  it("is 400 for an item that does not exist, before asking Claude", async () => {
    const { llm, send } = setup();
    expect(await send("/phrases/check", check({ code: "PV999" }))).toMatchObject({ status: 400, body: { error: "invalid_check" } });
    expect(llm.requests).toHaveLength(0);
  });
});
