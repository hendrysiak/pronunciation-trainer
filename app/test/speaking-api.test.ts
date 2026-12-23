import { emptySpeaking } from "@pronunciation-trainer/core";
import { describe, expect, it } from "vitest";
import { commentVersions, guessWord, loadSpeaking, saveTelling } from "../src/speaking/api";

const API = "https://api.example.com/";
const speaking = emptySpeaking("learner-1");

function fakeFetch(body: object) {
  const calls: { url: string; body: unknown }[] = [];
  const fn = (async (url: URL, init?: RequestInit) => {
    calls.push({ url: String(url), body: init?.body === undefined ? null : JSON.parse(String(init.body)) });
    return Response.json(body);
  }) as unknown as typeof fetch;
  return { fn, calls };
}

const telling = { id: "telling-0001", story: "story-0001", topic: "lucky", pace: { words: 200, seconds: 120, wordsPerMinute: 100, pauses: 20, pauseSeconds: 18 } };
const versions = { situation: "running-late", versions: { friend: "a", colleague: "b", client: "c" } };
const explanation = { card: "deadline", transcript: "The last possible day" };

describe("the speaking requests", () => {
  it("send what was said or measured and read the answers", async () => {
    const body = { speaking, comments: [], guess: "deadline", guessed: true, banned: [] };
    const { fn, calls } = fakeFetch(body);
    expect(await loadSpeaking(API, fn)).toEqual({ kind: "ok", body: speaking });
    expect(await saveTelling(API, telling, fn)).toEqual({ kind: "ok", body: speaking });
    expect(await commentVersions(API, versions, fn)).toEqual({ kind: "ok", body });
    expect(await guessWord(API, explanation, fn)).toEqual({ kind: "ok", body });
    expect(calls).toEqual([
      { url: `${API}speaking`, body: null },
      { url: `${API}stories/tellings`, body: telling },
      { url: `${API}register/comment`, body: versions },
      { url: `${API}words/guess`, body: explanation },
    ]);
  });

  it("report an answer that is not what was asked for", async () => {
    const { fn } = fakeFetch({ speaking: null });
    for (const result of [loadSpeaking(API, fn), saveTelling(API, telling, fn), commentVersions(API, versions, fn), guessWord(API, explanation, fn)]) {
      expect(await result).toMatchObject({ kind: "error", error: "unreadable" });
    }
  });
});
