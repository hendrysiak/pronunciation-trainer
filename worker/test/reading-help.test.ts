import { describe, expect, it } from "vitest";
import type { CheckAnswersResponse, NarratorResponse, QuestionsResponse, ReadingResponse, TranslationResponse, VocabularyResponse } from "@pronunciation-trainer/core";
import { handle, type Deps } from "../src/app";
import { createDataStore, READING, VOCABULARY } from "../src/data-store";
import { LlmError } from "../src/llm";
import { createLibriVoxCatalogue, type NarratorCatalogue } from "../src/narrator-catalogue";
import { createReadingStore } from "../src/reading-store";
import { asOwner, baseDeps, catalogue, config, fakeLlm, get, MemoryStorage, postJson } from "./helpers";

const DAY = new Date("2026-12-23T09:00:00.000Z");

const narrators: NarratorCatalogue = {
  async find(title) {
    return [{ id: 253, title, seconds: 40_000, sections: 61 }];
  },
  async recording(id) {
    if (id !== 253) return null;
    const sections = [1, 2, 3].map((number) => ({ number, title: `Chapter ${number}`, url: `https://www.archive.org/download/pp/${number}.mp3`, seconds: 600 }));
    return { recording: id, title: "Pride and Prejudice", readers: ["A Reader"], sections };
  },
};

function setup(answers: unknown[] = [null]) {
  const storage = new MemoryStorage();
  const llm = fakeLlm(answers);
  const data = createDataStore(storage, config.learnerId, { catalogue, sleep: async () => {}, now: () => DAY });
  const deps: Deps = { ...baseDeps, llm, data, reading: createReadingStore(storage), narrators, now: () => DAY };
  const send = async <T>(path: string, body?: unknown, over: Partial<Deps> = {}) => {
    const res = await handle(body === undefined ? get(path, asOwner()) : postJson(path, body), { ...deps, ...over });
    return { status: res.status, body: (await res.json()) as T };
  };
  return { storage, llm, send };
}

describe("POST /reading/translate", () => {
  const request = { word: "gave", sentence: "At last she gave it up." };

  it("asks Claude what the word means in its sentence, and keeps nothing", async () => {
    const { storage, llm, send } = setup([{ term: "give up", translation: "zrezygnować", note: "" }]);
    const { status, body } = await send<TranslationResponse>("/reading/translate", request);
    expect(status).toBe(201);
    expect(body.translation).toEqual({ term: "give up", translation: "zrezygnować", note: "" });
    expect(body.ipa).toMatch(/e/);
    expect(llm.requests[0]).toMatchObject({ purpose: "translation", model: "claude-haiku-5-5" });
    expect(llm.requests[0]!.prompt).toContain("At last she gave it up.");
    expect(storage.files.size).toBe(0);
  });

  it("says what is wrong with a request or an answer", async () => {
    expect((await setup().send("/reading/translate", { ...request, word: "keep" })).status).toBe(400);
    expect((await setup([{ term: "", translation: "", note: "" }]).send("/reading/translate", request)).status).toBe(502);
    expect((await setup().send("/reading/translate", request, { llm: null })).status).toBe(503);
  });
});

describe("POST /reading/translate/sentence", () => {
  const request = { sentence: "At last she gave it up.", context: "Jane had tried for years. At last she gave it up." };

  it("asks Claude for the whole sentence, with the text around it, and keeps nothing", async () => {
    const translation = { translation: "W końcu dała sobie z tym spokój.", note: "" };
    const { storage, llm, send } = setup([translation]);
    const { status, body } = await send("/reading/translate/sentence", request);
    expect(status).toBe(201);
    expect(body).toEqual({ translation });
    expect(llm.requests[0]).toMatchObject({ purpose: "translation", model: "claude-haiku-5-5" });
    expect(llm.requests[0]!.prompt).toContain("Jane had tried for years.");
    expect(storage.files.size).toBe(0);
  });

  it("says what is wrong with a request or an answer", async () => {
    expect((await setup().send("/reading/translate/sentence", { sentence: request.sentence })).status).toBe(400);
    expect((await setup([{ translation: "" }]).send("/reading/translate/sentence", request)).status).toBe(502);
    expect((await setup().send("/reading/translate/sentence", request, { llm: null })).status).toBe(503);
  });
});

describe("/vocabulary", () => {
  const word = { term: "give up", translation: "zrezygnować", sentence: "At last she gave it up.", form: "gave", book: "gutenberg-1342" };

  it("adds a word, reviews it and takes it off", async () => {
    const { send } = setup();
    expect((await send<VocabularyResponse>("/vocabulary")).body.vocabulary.words).toEqual([]);
    const added = await send<VocabularyResponse>("/vocabulary", word);
    expect(added.status).toBe(201);
    expect(added.body.vocabulary.words).toEqual([{ ...word, addedAt: DAY.toISOString(), card: null }]);
    const reviewed = await send<VocabularyResponse>("/vocabulary/reviews", { id: "review-0001", term: "give up", grade: "knew" });
    expect(reviewed.body.vocabulary.words[0]!.card!.due > "2026-12-23").toBe(true);
    expect((await send("/vocabulary/reviews", { id: "review-0002", term: "give up", grade: "great" })).status).toBe(400);
    expect((await send<VocabularyResponse>("/vocabulary/remove", { term: "give up" })).body.vocabulary.words).toEqual([]);
  });

  it("keeps a whole sentence", async () => {
    const { send } = setup();
    const sentence = { term: "At last she gave it up.", translation: "W końcu dała sobie z tym spokój.", sentence: "", form: "", book: "gutenberg-1342", whole: true };
    expect((await send("/vocabulary", sentence)).status).toBe(201);
    expect((await send<VocabularyResponse>("/vocabulary")).body.vocabulary.words).toEqual([{ ...sentence, addedAt: DAY.toISOString(), card: null }]);
    expect((await send<VocabularyResponse>("/vocabulary/reviews", { id: "review-0001", term: sentence.term, grade: "hard" })).body.vocabulary.words[0]!.card).not.toBeNull();
  });

  it("never writes over a file that does not read", async () => {
    const { storage, send } = setup();
    storage.put(VOCABULARY, "{ broken");
    expect((await send("/vocabulary", word)).status).toBe(502);
    expect(storage.files.get(VOCABULARY)!.content).toBe("{ broken");
  });
});

describe("Comprehension Check", () => {
  const written = ["one", "two", "three"].map((n) => ({ question: `Question ${n}?`, right: `right ${n}`, wrong: [`a ${n}`, `b ${n}`, `c ${n}`] }));

  async function questions() {
    const { body } = await setup([{ questions: written }]).send<QuestionsResponse>("/reading/questions", { text: "A chapter." });
    return body.questions;
  }
  const choice = (option: number) => ({ kind: "choice", option });
  const said = (text: string, spoken = false) => ({ kind: "text", text, spoken });
  const check = (answers: object[]) => ({ id: "check-0001", book: "gutenberg-1342", chapter: 0, answers });

  it("gives three questions about the text", async () => {
    const { llm, send } = setup([{ questions: written }]);
    const { status, body } = await send<QuestionsResponse>("/reading/questions", { text: "It is a truth universally acknowledged." });
    expect(status).toBe(201);
    expect(body.questions.map((q) => q.options[q.right])).toEqual(["right one", "right two", "right three"]);
    expect(llm.requests[0]!.purpose).toBe("comprehension");
    expect(llm.requests[0]!.prompt).toContain("It is a truth universally acknowledged.");
    expect((await setup([{ questions: written.slice(1) }]).send("/reading/questions", { text: "A chapter." })).status).toBe(502);
  });

  it("marks choices without Claude and stores the result", async () => {
    const q = await questions();
    const { storage, llm, send } = setup();
    const answers = q.map((question, i) => ({ question, answer: choice(i === 0 ? (question.right + 1) % 4 : question.right) }));
    const { body } = await send<CheckAnswersResponse>("/reading/checks", check(answers));
    expect(body.results.map((r) => r.correct)).toEqual([false, true, true]);
    expect(body.reading!.checks).toEqual([{ id: "check-0001", book: "gutenberg-1342", chapter: 0, at: DAY.toISOString(), correct: 2, total: 3 }]);
    expect(llm.requests).toEqual([]);
    expect(storage.files.has(READING)).toBe(true);
  });

  it("asks Claude once about all answers in the Learner's own words", async () => {
    const q = await questions();
    const marks = [{ number: 2, correct: true, feedback: "Tak." }, { number: 3, correct: false, feedback: "Nie." }];
    const { llm, send } = setup([{ marks }]);
    const answers = [choice(q[0]!.right), said("because he was proud"), said("no idea", true)].map((answer, i) => ({ question: q[i], answer }));
    const { body } = await send<CheckAnswersResponse>("/reading/checks", check(answers));
    expect(body.results).toEqual([{ correct: true, feedback: "" }, { correct: true, feedback: "Tak." }, { correct: false, feedback: "Nie." }]);
    expect(llm.requests).toHaveLength(1);
    expect(llm.requests[0]!.prompt).toContain('(spoken): "no idea"');
  });

  it("gives the marks even when they cannot be stored, and stores nothing unmarked", async () => {
    const q = await questions();
    const answers = q.map((question) => ({ question, answer: choice(question.right) }));
    const { body } = await setup().send<CheckAnswersResponse>("/reading/checks", check(answers), { data: null });
    expect(body).toEqual({ results: answers.map(() => ({ correct: true, feedback: "" })), reading: null });
    const failed = setup([new LlmError("unavailable", "down")]);
    expect((await failed.send("/reading/checks", check(q.map((question) => ({ question, answer: said("x") }))))).status).toBeGreaterThanOrEqual(500);
    expect(failed.storage.files.has(READING)).toBe(false);
  });
});

describe("/reading/progress", () => {
  it("adds up what was read, a report sent twice only once", async () => {
    const { send } = setup();
    const report = { id: "report-0001", day: "2026-12-23", book: "gutenberg-1342", chapter: 2, paragraph: 7, seconds: 300, words: 900, exercise: "aloud" };
    await send("/reading/progress", report);
    await send("/reading/progress", report);
    const { body } = await send<ReadingResponse>("/reading/progress");
    expect(body.reading.books["gutenberg-1342"]).toEqual({ chapter: 2, paragraph: 7, at: DAY.toISOString(), seconds: 300, words: 900 });
    expect(body.reading.exercises).toEqual({ aloud: DAY.toISOString() });
    expect((await send("/reading/progress", { ...report, seconds: -1 })).status).toBe(400);
  });
});

describe("narrators", () => {
  const path = "/reading/books/gutenberg-1342/narrator";

  it("finds recordings of a book", async () => {
    const { send } = setup();
    expect((await send<{ recordings: unknown[] }>("/reading/narrators?title=Emma&author=Jane%20Austen")).body.recordings).toEqual([{ id: 253, title: "Emma", seconds: 40_000, sections: 61 }]);
    expect((await send("/reading/narrators?title=")).status).toBe(400);
    expect((await send<{ sections: unknown[] }>("/reading/narrators/253")).body.sections).toHaveLength(3);
    expect((await send("/reading/narrators/7")).status).toBe(404);
  });

  it("writes which sections to match, and does not ask for finished ones again", async () => {
    const { storage, send } = setup();
    expect((await send<NarratorResponse>(path)).body).toEqual({ request: null, status: null });
    const first = await send<NarratorResponse>(path, { recording: 253, wanted: [1, 2, 99] });
    expect(first.status).toBe(201);
    expect(first.body.request).toMatchObject({ recording: 253, wanted: [1, 2], readers: ["A Reader"] });
    expect(JSON.parse(storage.files.get("books/gutenberg-1342/narrator/request.json")!.content)).toEqual(first.body.request);

    // Section 1 is done and 2 failed: 2 can be asked for again, 1 cannot.
    storage.put("books/gutenberg-1342/narrator/status.json", JSON.stringify({ recording: 253, sections: { 1: { chapters: [0] }, 2: { chapters: [], error: "download" } } }));
    expect((await send<NarratorResponse>(path, { recording: 253, wanted: [1, 2, 3] })).body.request!.wanted).toEqual([2, 3]);
    expect((await send(path, { recording: 253, wanted: [1] })).status).toBe(200);
    expect((await send(path, { recording: 7, wanted: [1] })).status).toBe(404);
  });

  it("passes on the word times of a chapter", async () => {
    const { storage, send } = setup();
    expect((await send(`${path}/0`)).status).toBe(404);
    storage.put("books/gutenberg-1342/narrator/chapter-0.json", '{"recording":253,"parts":[]}');
    expect((await send(`${path}/0`)).body).toEqual({ recording: 253, parts: [] });
  });
});

describe("LibriVox catalogue", () => {
  const book = (over: object) => ({ id: "253", title: "Pride and Prejudice", language: "English", num_sections: "61", totaltimesecs: 41_600, ...over });

  it("lists the author's books and compares the title itself", async () => {
    const urls: URL[] = [];
    const fetchFn = (async (url: URL) => {
      urls.push(url);
      return Response.json({
        books: [book({}), book({ id: "4", title: "Pride and Prejudice (version 4)" }), book({ id: "5", title: "Emma" }), book({ id: "6", language: "German" })],
      });
    }) as unknown as typeof fetch;
    const found = await createLibriVoxCatalogue(fetchFn).find("Pride and Prejudice: A Novel", "Austen, Jane");
    expect(found.map((r) => r.id)).toEqual([253, 4]);
    expect(found[0]).toEqual({ id: 253, title: "Pride and Prejudice", seconds: 41_600, sections: 61 });
    expect(urls).toHaveLength(1);
    expect(urls[0]!.searchParams.get("author")).toBe("Austen");
  });

  it("takes LibriVox's 404 as nothing found, and looks by title next", async () => {
    const asked: (string | null)[] = [];
    const fetchFn = (async (url: URL) => {
      asked.push(url.searchParams.get("author"), url.searchParams.get("title"));
      return Response.json({ error: "Audiobooks could not be found" }, { status: 404 });
    }) as unknown as typeof fetch;
    expect(await createLibriVoxCatalogue(fetchFn).find("The Unknown Book", "Jo March")).toEqual([]);
    expect(asked).toEqual(["March", null, null, "^The Unknown Book"]);
  });

  it("reads the sections, only from archive.org and over HTTPS", async () => {
    const section = (n: number, listen_url: string) => ({ section_number: String(n), title: `Chapter ${n}`, listen_url, playtime: "600", readers: [{ display_name: "A Reader" }] });
    const fetchFn = (async () =>
      Response.json({ books: [{ ...book({}), sections: [section(2, "http://www.archive.org/download/pp/2.mp3"), section(1, "https://www.archive.org/download/pp/1.mp3"), section(3, "https://example.com/3.mp3")] }] })) as unknown as typeof fetch;
    const recording = await createLibriVoxCatalogue(fetchFn).recording(253);
    expect(recording!.sections.map((s) => s.url)).toEqual(["https://www.archive.org/download/pp/1.mp3", "https://www.archive.org/download/pp/2.mp3"]);
    expect(recording!.sections[0]!.seconds).toBe(600);
    expect(recording!.readers).toEqual(["A Reader"]);
  });
});
