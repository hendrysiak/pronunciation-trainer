import { emptyWords } from "@pronunciation-trainer/core";
import { describe, expect, it } from "vitest";
import { addWord, loadWords, removeWord, submitWordReview } from "../src/words/api";

const API = "https://api.example.com/";
const words = emptyWords("learner-1");

function fakeFetch(respond: () => Response) {
  const calls: { url: string; method: string | undefined; body: unknown }[] = [];
  const fn = (async (url: URL, init?: RequestInit) => {
    calls.push({ url: String(url), method: init?.method, body: init?.body === undefined ? null : JSON.parse(String(init.body)) });
    return respond();
  }) as unknown as typeof fetch;
  return { fn, calls };
}

describe("the Word List requests", () => {
  it("read, add and remove words", async () => {
    const { fn, calls } = fakeFetch(() => Response.json({ words }));
    expect(await loadWords(API, fn)).toEqual({ kind: "ok", body: words });
    await addWord(API, { word: "deploy", tag: "it" }, fn);
    await removeWord(API, "deploy", fn);
    expect(calls).toEqual([
      { url: `${API}words`, method: "GET", body: null },
      { url: `${API}words`, method: "POST", body: { word: "deploy", tag: "it" } },
      { url: `${API}words/remove`, method: "POST", body: { word: "deploy" } },
    ]);
  });

  it("send a review and take in the new list", async () => {
    const { fn, calls } = fakeFetch(() => Response.json({ words, azureUsage: null }, { status: 201 }));
    expect(await submitWordReview(API, { reviewId: "review-0001", word: "data", attempts: [] }, fn)).toEqual({ kind: "ok", body: { words, azureUsage: null } });
    expect(calls[0]!.url).toBe(`${API}words/reviews`);
  });

  it("report a refused word and an answer without the list", async () => {
    const refused = fakeFetch(() => Response.json({ error: "invalid_word" }, { status: 400 }));
    expect(await addWord(API, { word: "42", tag: "it" }, refused.fn)).toEqual({ kind: "error", status: 400, error: "invalid_word" });
    expect(await loadWords(API, fakeFetch(() => Response.json({})).fn)).toMatchObject({ kind: "error", error: "unreadable" });
  });
});
