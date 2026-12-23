import { emptyPhrases } from "@pronunciation-trainer/core";
import { describe, expect, it } from "vitest";
import { checkSentence, loadPhrases, takeSet } from "../src/phrases/api";

const API = "https://api.example.com/";
const phrases = emptyPhrases("learner-1");

function fakeFetch(respond: () => Response) {
  const calls: { url: string; body: unknown }[] = [];
  const fn = (async (url: URL, init?: RequestInit) => {
    calls.push({ url: String(url), body: init?.body === undefined ? null : JSON.parse(String(init.body)) });
    return respond();
  }) as unknown as typeof fetch;
  return { fn, calls };
}

describe("the Phrase Set requests", () => {
  it("read the sets, take one and check a sentence", async () => {
    const check = { result: "correct", corrected: "", feedback: "" };
    const { fn, calls } = fakeFetch(() => Response.json({ phrases, check }));
    const submission = { id: "review-0001", code: "PV1", sentence: "I figured it out", hinted: false };
    expect(await loadPhrases(API, fn)).toEqual({ kind: "ok", body: phrases });
    expect(await takeSet(API, "PS1", fn)).toEqual({ kind: "ok", body: phrases });
    expect(await checkSentence(API, submission, fn)).toEqual({ kind: "ok", body: { phrases, check } });
    expect(calls).toEqual([
      { url: `${API}phrases`, body: null },
      { url: `${API}phrases/sets`, body: { code: "PS1" } },
      { url: `${API}phrases/check`, body: submission },
    ]);
  });

  it("report an answer without the reviews or the check", async () => {
    expect(await loadPhrases(API, fakeFetch(() => Response.json({})).fn)).toMatchObject({ kind: "error", error: "unreadable" });
    expect(await checkSentence(API, { id: "review-0001", code: "PV1", sentence: "", hinted: false }, fakeFetch(() => Response.json({ phrases })).fn)).toMatchObject({ kind: "error", error: "unreadable" });
  });
});
