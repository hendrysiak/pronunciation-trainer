import { describe, expect, it } from "vitest";
import {
  addVocabulary, emptyVocabulary, InvalidSubmission, parseNewVocabulary, parseSentenceRequest, parseTranslationRequest, parseVocabulary, readSentenceTranslation, readTranslation,
  removeVocabulary, reviewVocabulary, sharedReviews, vocabularyQueue, vocabularyStats, type LearnerVocabulary, type VocabularyGrade,
} from "../src/index";

const on = (day: number) => new Date(Date.UTC(2026, 11, day, 9));
const word = (term: string) => ({ term, translation: "poddać się", sentence: `He ${term} at last.`, form: term, book: "gutenberg-1342" });
const list = (...terms: string[]) => terms.reduce((v, t) => addVocabulary(v, word(t), on(1)), emptyVocabulary("learner-1"));
const review = (v: LearnerVocabulary, term: string, grade: VocabularyGrade, day: number) => reviewVocabulary(v, { id: `review-${term}-${day}`, term, grade }, on(day));

describe("the Vocabulary List", () => {
  it("keeps a term once, whatever its case, and forgets a removed one", () => {
    const v = list("give up");
    expect(addVocabulary(v, word("Give  up"), on(2))).toBe(v);
    expect(removeVocabulary(v, "GIVE UP").words).toEqual([]);
    expect(removeVocabulary(v, "nope")).toBe(v);
  });

  it("keeps a whole sentence next to words, longer than a word may be, and reads it back", () => {
    const sentence = "It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife.";
    const card = parseNewVocabulary({ term: sentence, translation: "Jest prawdą powszechnie znaną…", sentence: "", form: "", book: "gutenberg-1342", whole: true });
    const v = review(addVocabulary(list("give up"), card, on(1)), sentence, "knew", 1);
    expect(v.words[1]).toMatchObject({ term: sentence, whole: true, card: { due: expect.any(String) } });
    expect(parseVocabulary(JSON.parse(JSON.stringify(v)))).toEqual(v);
    expect(() => parseNewVocabulary({ ...card, whole: undefined })).toThrow(InvalidSubmission);
    expect(() => parseNewVocabulary({ ...card, term: "a".repeat(801) })).toThrow(InvalidSubmission);
  });

  it("brings a word back later the better it was known", () => {
    const due = (grade: VocabularyGrade) => review(list("give up"), "give up", grade, 1).words[0]!.card!.due;
    expect(due("forgot")).toBe("2026-12-02");
    expect(due("hard") >= due("forgot")).toBe(true);
    expect(due("knew") > due("hard")).toBe(true);
  });

  it("counts only the first review of a day, and none of an unknown term", () => {
    const once = review(list("give up"), "give up", "forgot", 1);
    expect(reviewVocabulary(once, { id: "review-later", term: "give up", grade: "knew" }, on(1))).toBe(once);
    expect(review(once, "nope", "knew", 1)).toBe(once);
  });

  it("queues overdue words before new ones and leaves out what is not due", () => {
    let v = list("a", "b", "c", "d");
    v = review(v, "b", "forgot", 2);
    v = review(v, "c", "forgot", 1);
    v = review(v, "d", "knew", 3);
    expect(vocabularyQueue(v.words, on(3)).map((w) => w.term)).toEqual(["c", "b", "a"]);
    expect(vocabularyStats(v.words, on(3))).toEqual({ total: 4, due: 3, reviewedToday: 1 });
  });

  it("reads back what it stored, and nothing else", () => {
    const v = review(list("a"), "a", "knew", 1);
    expect(parseVocabulary(JSON.parse(JSON.stringify(v)))).toEqual(v);
    expect(parseVocabulary({ ...v, words: [{ term: "a" }] })).toBeNull();
  });
});

describe("sharedReviews", () => {
  it("shares 15 cards a day between both lists", () => {
    const share = (forStart: number, due: number, wordsToday = 0, reviewedToday = 0) => sharedReviews({ forStart }, { due, reviewedToday }, wordsToday);
    expect(share(15, 40)).toEqual({ words: 8, vocabulary: 7 });
    expect(share(15, 3)).toEqual({ words: 12, vocabulary: 3 });
    expect(share(2, 40)).toEqual({ words: 2, vocabulary: 13 });
    expect(share(5, 40, 10, 5)).toEqual({ words: 0, vocabulary: 0 });
    expect(share(15, 0)).toEqual({ words: 15, vocabulary: 0 });
  });
});

describe("requests and Claude's translation", () => {
  it("refuses what does not fit a card", () => {
    expect(parseNewVocabulary({ ...word("a"), term: " give  up " }).term).toBe("give up");
    expect(() => parseNewVocabulary({ ...word("a"), translation: "" })).toThrow(InvalidSubmission);
    expect(() => parseNewVocabulary({ ...word("a"), book: "../x" })).toThrow(InvalidSubmission);
    expect(() => parseTranslationRequest({ word: "cat", sentence: "A dog." })).toThrow(InvalidSubmission);
    expect(readTranslation({ term: "give up", translation: "poddać się", note: "" })).toEqual({ term: "give up", translation: "poddać się", note: "" });
    expect(readTranslation({ term: "", translation: "x", note: "" })).toBeNull();
  });
});

describe("translating a sentence", () => {
  it("takes the sentence with the text around it", () => {
    const request = { sentence: "She gave it up.", context: "He asked again. She gave it up. Nobody spoke." };
    expect(parseSentenceRequest(request)).toEqual(request);
    expect(() => parseSentenceRequest({ ...request, sentence: " " })).toThrow(InvalidSubmission);
  });

  it("refuses an answer without a translation and drops a note that is too long", () => {
    expect(readSentenceTranslation({ translation: " ", note: "" })).toBeNull();
    expect(readSentenceTranslation({ translation: "Zrezygnowała. ", note: "x".repeat(301) })).toEqual({ translation: "Zrezygnowała.", note: "" });
  });
});
