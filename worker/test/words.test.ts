import { describe, expect, it } from "vitest";
import type { Attempt, WordReviewResponse, WordsResponse } from "@pronunciation-trainer/core";
import { handle, type Deps } from "../src/app";
import { attemptsPath, createDataStore, WORDS } from "../src/data-store";
import { asOwner, baseDeps, catalogue, config, get, MemoryStorage, postJson } from "./helpers";

const DAY = new Date("2026-12-22T09:00:00.000Z");

function setup() {
  const storage = new MemoryStorage();
  const data = createDataStore(storage, config.learnerId, { catalogue, sleep: async () => {}, now: () => DAY });
  const deps: Deps = { ...baseDeps, data, now: () => DAY };
  const send = async <T>(path: string, body?: unknown) => {
    const res = await handle(body === undefined ? get(path, asOwner()) : postJson(path, body), deps);
    return { status: res.status, body: (await res.json()) as T };
  };
  return { storage, deps, send };
}

const attempt = (accuracy: number): Attempt => ({
  schemaVersion: 1,
  referenceText: "data",
  recognizedText: "data",
  scores: { pronunciation: accuracy, accuracy, fluency: 90, completeness: 100, prosody: null },
  words: [{ word: "data", accuracy, errorType: "None", phonemes: [] }],
});
const review = (accuracy: number, reviewId = "review-0001") => ({ reviewId, word: "data", attempts: [{ activity: "word-review", audioSeconds: 2, attempt: attempt(accuracy) }] });

describe("/words", () => {
  it("starts empty, without a file", async () => {
    const { storage, send } = setup();
    expect(await send("/words")).toEqual({ status: 200, body: { words: { learnerId: "learner-1", schemaVersion: 1, own: [], removed: [], cards: {} } } });
    expect(storage.files.has(WORDS)).toBe(false);
  });

  it("adds a word with its pronunciation, and removes words", async () => {
    const { send } = setup();
    const added = await send<WordsResponse>("/words", { word: "request", tag: "it" });
    expect(added.status).toBe(201);
    expect(added.body.words.own).toEqual([{ word: "request", tag: "it", ipa: "ɹɪˈkwɛst", addedAt: DAY.toISOString() }]);
    await send("/words/remove", { word: "data" });
    await send("/words/remove", { word: "request" });
    expect((await send<WordsResponse>("/words")).body.words).toMatchObject({ own: [], removed: ["data"] });
  });

  it("is 400 for something that is not a word", async () => {
    const { send } = setup();
    expect(await send("/words", { word: "123", tag: "it" })).toMatchObject({ status: 400, body: { error: "invalid_word" } });
    expect(await send("/words/remove", {})).toMatchObject({ status: 400, body: { error: "invalid_word" } });
  });

  it("never writes over a file that does not read", async () => {
    const { storage, send } = setup();
    await storage.write(WORDS, "{ broken", null);
    expect(await send("/words", { word: "request", tag: "it" })).toMatchObject({ status: 502 });
    expect(storage.files.get(WORDS)!.content).toBe("{ broken");
  });
});

describe("POST /words/reviews", () => {
  it("stores the Attempt and sets when the word comes back", async () => {
    const { storage, send } = setup();
    const { status, body } = await send<WordReviewResponse>("/words/reviews", review(40));
    expect(status).toBe(201);
    expect(body.words.cards.data).toMatchObject({ due: "2026-12-23", interval: 1 });
    expect(body.azureUsage).toMatchObject({ seconds: 2 });
    expect(storage.files.get(attemptsPath("2026-12-22"))!.content).toContain('"activity":"word-review"');
  });

  it("counts and stores a resent review once", async () => {
    const { storage, send } = setup();
    const first = await send<WordReviewResponse>("/words/reviews", review(90));
    const again = await send<WordReviewResponse>("/words/reviews", review(90));
    expect(again.body).toEqual(first.body);
    expect(storage.files.get(attemptsPath("2026-12-22"))!.content.trim().split("\n")).toHaveLength(1);
  });

  it("is 400 for a recording of another activity", async () => {
    const { send } = setup();
    const wrong = { ...review(90), attempts: [{ ...review(90).attempts[0], activity: "free-practice" }] };
    expect(await send("/words/reviews", wrong)).toMatchObject({ status: 400, body: { error: "invalid_review" } });
  });
});
