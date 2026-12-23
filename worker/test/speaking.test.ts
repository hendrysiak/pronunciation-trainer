import { describe, expect, it } from "vitest";
import type { GuessResponse, RegisterResponse, SpeakingResponse } from "@pronunciation-trainer/core";
import { handle, type Deps } from "../src/app";
import { createDataStore, SPEAKING } from "../src/data-store";
import { LlmError } from "../src/llm";
import { asOwner, baseDeps, catalogue, config, fakeLlm, get, MemoryStorage, postJson } from "./helpers";

const DAY = new Date("2026-12-23T09:00:00.000Z");
const AT = DAY.toISOString();

function setup(answers: unknown[] = []) {
  const storage = new MemoryStorage();
  const llm = fakeLlm(answers);
  const data = createDataStore(storage, config.learnerId, { catalogue, sleep: async () => {}, now: () => DAY });
  let deps: Deps = { ...baseDeps, llm, data, now: () => DAY };
  const send = async <T>(path: string, body?: unknown) => {
    const res = await handle(body === undefined ? get(path, asOwner()) : postJson(path, body), deps);
    return { status: res.status, body: (await res.json()) as T };
  };
  return { storage, llm, send, on: (now: string) => (deps = { ...deps, now: () => new Date(now) }) };
}

describe("GET /speaking", () => {
  it("starts empty, without a file, and is only for the owner", async () => {
    const { storage, send } = setup();
    expect(await send("/speaking")).toEqual({ status: 200, body: { speaking: { learnerId: "learner-1", schemaVersion: 1, stories: [], situations: {}, cards: {} } } });
    expect(storage.files.size).toBe(0);
    expect((await handle(get("/speaking"), baseDeps)).status).toBe(403);
  });
});

describe("POST /register/comment", () => {
  const versions = { friend: "Hey, start without me", colleague: "Can you start without me", client: "You must wait 20 minutes" };
  const comment = (audience: string, tone = "fits") => ({ audience, tone, comment: "Brzmi naturalnie.", natural: "I'm running late." });
  const answer = { versions: [comment("friend"), comment("colleague"), comment("client", "too-direct")] };

  it("comments on the tone of each version and remembers only that it was done", async () => {
    const { storage, llm, send } = setup([answer]);
    const { status, body } = await send<RegisterResponse>("/register/comment", { situation: "running-late", versions });
    expect(status).toBe(201);
    expect(body.comments.map((c) => [c.audience, c.tone])).toEqual([["friend", "fits"], ["colleague", "fits"], ["client", "too-direct"]]);
    expect(body.speaking!.situations).toEqual({ "running-late": AT });

    expect(llm.requests).toHaveLength(1);
    expect(llm.requests[0]).toMatchObject({ purpose: "register", model: "claude-haiku-5-5" });
    for (const text of Object.values(versions)) expect(llm.requests[0]!.prompt).toContain(JSON.stringify(text));

    // No profile, no Attempt, nothing of what was said.
    expect([...storage.files.keys()]).toEqual([SPEAKING]);
    expect(storage.files.get(SPEAKING)!.content).not.toContain("20 minutes");
  });

  it.each([
    ["leaves one version out", { versions: answer.versions.slice(1) }],
    ["has an unknown tone", { versions: [comment("friend", "great"), ...answer.versions.slice(1)] }],
    ["does not come", new LlmError("unavailable", "529")],
  ])("is 502 and stores nothing when Claude's answer %s", async (_, bad) => {
    const { storage, send } = setup([bad]);
    expect(await send("/register/comment", { situation: "running-late", versions })).toMatchObject({ status: 502, body: { error: "llm_unavailable" } });
    expect(storage.files.size).toBe(0);
  });

  it("is 400 for an unknown situation or a missing version, before asking Claude", async () => {
    const { llm, send } = setup([answer]);
    expect(await send("/register/comment", { situation: "nope", versions })).toMatchObject({ status: 400, body: { error: "invalid_versions" } });
    expect(await send("/register/comment", { situation: "running-late", versions: { ...versions, client: "" } })).toMatchObject({ status: 400 });
    expect(llm.requests).toHaveLength(0);
  });

  it("still gives the comments when the date cannot be stored", async () => {
    const { storage, send } = setup([answer]);
    storage.put(SPEAKING, "{ broken");
    const { status, body } = await send<RegisterResponse>("/register/comment", { situation: "running-late", versions });
    expect(status).toBe(201);
    expect(body.comments).toHaveLength(3);
    expect(body.speaking).toBeNull();
    expect(storage.files.get(SPEAKING)!.content).toBe("{ broken");
  });
});

describe("POST /words/guess", () => {
  const explain = (transcript: string) => ({ card: "deadline", transcript });

  it("has Claude guess without telling it the word", async () => {
    const { llm, send } = setup([{ guess: "deadline" }]);
    const { status, body } = await send<GuessResponse>("/words/guess", explain("The last possible day to hand something in"));
    expect(status).toBe(201);
    expect(body).toMatchObject({ guess: "deadline", guessed: true, banned: [], speaking: { cards: { deadline: AT } } });
    expect(llm.requests[0]).toMatchObject({ purpose: "guessing", model: "claude-haiku-5-5" });
    expect(`${llm.requests[0]!.system}${llm.requests[0]!.prompt}`).not.toMatch(/deadline/i);
  });

  it("names the words that were not allowed, and hides them from Claude", async () => {
    const { llm, send } = setup([{ guess: "exam" }]);
    const { body } = await send<GuessResponse>("/words/guess", explain("The deadline is when you must have finished your work"));
    expect(body).toMatchObject({ guess: "exam", guessed: false, banned: ["deadline", "finished"] });
    expect(llm.requests[0]!.prompt).toContain("The […] is when you must have […] your work");
  });

  it("is 502 without a usable guess and 400 for an unknown card", async () => {
    const { storage, send } = setup([{ guess: "" }]);
    expect(await send("/words/guess", explain("Something"))).toMatchObject({ status: 502, body: { error: "llm_unavailable" } });
    expect(await send("/words/guess", { card: "nope", transcript: "Something" })).toMatchObject({ status: 400, body: { error: "invalid_explanation" } });
    expect(storage.files.size).toBe(0);
  });
});

describe("POST /stories/tellings", () => {
  const pace = { words: 200, seconds: 118.4, wordsPerMinute: 101, pauses: 20, pauseSeconds: 18 };
  const telling = (n: number) => ({ id: `telling-000${n}`, story: "story-0001", topic: "lucky", pace });

  it("keeps the pace of each telling, once", async () => {
    const { storage, send, on } = setup();
    expect((await send("/stories/tellings", telling(1))).status).toBe(201);
    await send("/stories/tellings", telling(2));
    const stored = storage.files.get(SPEAKING)!.content;
    await send("/stories/tellings", telling(2));
    expect(storage.files.get(SPEAKING)!.content).toBe(stored);
    on("2026-12-30T08:00:00.000Z");
    const { body } = await send<SpeakingResponse>("/stories/tellings", telling(3));
    expect(body.speaking!.stories[0]!.tellings.map((t) => t.kind)).toEqual(["first", "again", "later"]);
    expect((await send<SpeakingResponse>("/speaking")).body).toEqual(body);
  });

  it("is 400 for anything but numbers, and 502 when the file does not read", async () => {
    const { storage, send } = setup();
    expect(await send("/stories/tellings", { ...telling(1), transcript: "Once" })).toMatchObject({ status: 400, body: { error: "invalid_telling" } });
    storage.put(SPEAKING, "{ broken");
    expect(await send("/stories/tellings", telling(1))).toMatchObject({ status: 502 });
    expect(storage.files.get(SPEAKING)!.content).toBe("{ broken");
  });
});
