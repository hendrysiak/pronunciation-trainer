import type { Book } from "@pronunciation-trainer/core";
import { describe, expect, it } from "vitest";
import { readingApi, translate } from "../src/reading/api";

const book: Book = { id: "gutenberg-1", title: "A Book", author: "Somebody", source: "gutenberg", difficulty: "easier", chapters: [{ title: "I", paragraphs: ["Two words."] }] };

function fakeFetch(answer: (url: string, init: RequestInit) => Response) {
  const calls: { method: string; url: string; body: unknown }[] = [];
  const fetchFn = (async (url: URL, init: RequestInit = {}) => {
    calls.push({ method: init.method ?? "GET", url: String(url), body: init.body ? JSON.parse(String(init.body)) : null });
    return answer(String(url), init);
  }) as unknown as typeof fetch;
  return { fetchFn, calls };
}

describe("readingApi", () => {
  it("stores a book's text, then adds it to the library", async () => {
    const { fetchFn, calls } = fakeFetch((_, init) => Response.json(init.method === "PUT" ? { stored: true } : { book: JSON.parse(String(init.body)) }, { status: 201 }));
    const saved = await readingApi("https://api.example.com", fetchFn).saveBook(book);
    expect(calls.map((c) => [c.method, c.url])).toEqual([
      ["PUT", "https://api.example.com/reading/books/gutenberg-1"],
      ["POST", "https://api.example.com/reading/books"],
    ]);
    expect(calls[0]!.body).toEqual(book);
    expect(saved).toEqual({ kind: "ok", value: { id: "gutenberg-1", title: "A Book", author: "Somebody", source: "gutenberg", difficulty: "easier", chapters: 1, words: 2 } });
  });

  it("does not add a book whose text was not stored", async () => {
    const { fetchFn, calls } = fakeFetch(() => Response.json({ error: "too_large" }, { status: 413 }));
    expect(await readingApi("https://api.example.com", fetchFn).saveBook(book)).toEqual({ kind: "error", status: 413, error: "too_large" });
    expect(calls).toHaveLength(1);
  });

  it("checks the book and the audio it gets", async () => {
    const good = readingApi("https://api.example.com", fakeFetch(() => Response.json(book)).fetchFn);
    expect(await good.book("gutenberg-1")).toEqual({ kind: "ok", value: book });
    const bad = readingApi("https://api.example.com", fakeFetch(() => Response.json({ title: "x" })).fetchFn);
    expect(await bad.book("gutenberg-1")).toMatchObject({ kind: "error", error: "unreadable" });
    expect(await bad.audio("gutenberg-1", 0, 0)).toMatchObject({ kind: "error", error: "unreadable" });
  });
});

describe("waiting", () => {
  it("gives up on an answer that never comes, and on one that stops half-way", async () => {
    const late = () => new DOMException("signal timed out", "TimeoutError");
    const silent = readingApi("https://api.example.com", (async (_url: URL, init: RequestInit) => {
      expect(init.signal).toBeInstanceOf(AbortSignal);
      throw late();
    }) as unknown as typeof fetch);
    expect(await silent.search("sherlock holmes")).toEqual({ kind: "timeout" });
    expect(await silent.saveBook(book)).toEqual({ kind: "timeout" });
    const half = readingApi("https://api.example.com", (async () => new Response(new ReadableStream({ start: (c) => c.error(late()) }))) as unknown as typeof fetch);
    expect(await half.gutenbergEpub(1661)).toEqual({ kind: "timeout" });
    expect(await half.search("sherlock holmes")).toEqual({ kind: "timeout" });
  });
});

describe("translate", () => {
  it("sends the word with its sentence", async () => {
    const body = { translation: { term: "give up", translation: "zrezygnować", note: "" }, ipa: null };
    const { fetchFn, calls } = fakeFetch(() => Response.json(body, { status: 201 }));
    expect(await translate("https://api.example.com", { word: "gave", sentence: "She gave it up." }, fetchFn)).toEqual({ kind: "ok", body });
    expect(calls[0]!.url).toBe("https://api.example.com/reading/translate");
  });
});
