import { describe, expect, it } from "vitest";
import {
  addWord,
  emptyWords,
  InvalidSubmission,
  lexiconIpa,
  listedWords,
  loadCatalogue,
  loadLexicon,
  loadWordList,
  MASTERED_WORD_DAYS,
  MAX_SESSION_WORDS,
  parseNewWord,
  parseWordReview,
  parseWords,
  removeWord,
  reviewWord,
  wordQueue,
  wordScore,
  wordStats,
  type Attempt,
  type LearnerWords,
} from "../src/index";
import catalogueJson from "../../content/error-catalogue.v1.json" with { type: "json" };
import lexiconJson from "../../content/lexicon/lexicon.v1.json" with { type: "json" };
import wordListJson from "../../content/word-list.v1.json" with { type: "json" };

const list = loadWordList(wordListJson, loadCatalogue(catalogueJson));
const lexicon = loadLexicon(lexiconJson);
const none = emptyWords("learner-1");

/** Day 0 is 1 June 2027. */
const onDay = (n: number, time = "10:00") => new Date(Date.parse(`2027-06-01T${time}:00Z`) + n * 86_400_000);
const dayKey = (n: number) => onDay(n).toISOString().slice(0, 10);

let reviews = 0;
const review = (words: LearnerWords, word: string, score: number, n: number) => reviewWord(words, list, { id: `review-${++reviews}`, word, score }, onDay(n));
const queue = (words: LearnerWords, n: number) => wordQueue(listedWords(list, words), onDay(n), () => 0.5);
const stats = (words: LearnerWords, n: number) => wordStats(listedWords(list, words), onDay(n));

describe("reviewWord", () => {
  it("grades by Azure's score: 80 good, 60 hard, below 60 again", () => {
    const interval = (score: number) => review(review(none, "data", 90, 0), "data", score, 3).cards.data!.interval;
    expect(interval(100)).toBe(interval(80));
    expect(interval(79)).toBe(interval(60));
    expect(interval(59)).toBe(interval(0));
    expect(interval(80)).toBeGreaterThan(interval(79));
    expect(interval(60)).toBeGreaterThan(interval(59));
  });

  it("brings a forgotten word back the next day, and a known one after longer and longer breaks", () => {
    expect(review(none, "data", 30, 0).cards.data).toMatchObject({ due: dayKey(1), interval: 1, reps: 1 });
    let words = none;
    let day = 0;
    const intervals: number[] = [];
    for (let i = 0; i < 6; i++) {
      words = review(words, "data", 90, day);
      const { interval, due } = words.cards.data!;
      expect(due).toBe(dayKey(day + interval));
      intervals.push(interval);
      day += interval;
    }
    expect(intervals).toEqual([...intervals].sort((a, b) => a - b));
    expect(new Set(intervals).size).toBe(6);
    const lapsed = review(words, "data", 20, day);
    expect(lapsed.cards.data).toMatchObject({ lapses: 1 });
    expect(lapsed.cards.data!.interval).toBeLessThan(intervals.at(-1)!);
  });

  it("counts the first review of a day only, so repeating a weak word does not hide that it was weak", () => {
    const weak = review(none, "data", 30, 0);
    expect(review(weak, "data", 95, 0)).toBe(weak);
  });

  it("counts a review sent again once, even past midnight", () => {
    const once = reviewWord(none, list, { id: "review-again", word: "data", score: 90 }, onDay(0, "23:59"));
    expect(reviewWord(once, list, { id: "review-again", word: "data", score: 90 }, onDay(1, "00:01"))).toBe(once);
  });

  it("finds a word whatever its case, and leaves out one that is not on the list", () => {
    expect(Object.keys(review(none, "LINUX", 90, 0).cards)).toEqual(["linux"]);
    expect(review(none, "constructor", 90, 0)).toBe(none);
    expect(review(removeWord(none, list, "data"), "data", 90, 0).cards).toEqual({});
  });
});

describe("the queue of words", () => {
  it("has the most overdue first, then new words, then those not due, and last those of today", () => {
    let words = review(review(review(none, "data", 30, 0), "cache", 30, 2), "width", 90, 9);
    words = review(words, "height", 30, 10);
    const order = queue(words, 10).map((w) => w.word);
    expect(order.slice(0, 2)).toEqual(["data", "cache"]);
    expect(order.slice(-2)).toEqual(["width", "height"]);
    expect(order).toHaveLength(list.words.length);
  });
});

describe("the limit of a day", () => {
  /** Every built-in word reviewed on day 0 and forgotten: all are due on day 1. */
  const total = list.words.length;
  const backlog = list.words.reduce((words, { word }) => review(words, word, 30, 0), none);
  /** One day of 'Start': the due words it may give, all known. */
  function practise(words: LearnerWords, day: number, count = stats(words, day).forStart) {
    const done = queue(words, day).slice(0, count);
    return { done: done.map((w) => w.word), words: done.reduce((all, { word }) => review(all, word, 90, day), words) };
  }

  it("is 15 word cards, and what is over it moves to the next day", () => {
    expect(stats(backlog, 1)).toMatchObject({ due: total, forStart: MAX_SESSION_WORDS });
    const first = practise(backlog, 1);
    expect(stats(first.words, 1)).toMatchObject({ due: total - MAX_SESSION_WORDS, forStart: 0 });
    expect(stats(first.words, 2).forStart).toBe(MAX_SESSION_WORDS);
  });

  it("counts reviews done by hand that day", () => {
    expect(stats(practise(backlog, 1, 6).words, 1).forStart).toBe(9);
    expect(stats(practise(backlog, 1, 20).words, 1)).toMatchObject({ due: total - 20, forStart: 0 });
  });

  it("spreads the backlog of a long break over days, each word once", () => {
    let words = backlog;
    const seen: string[] = [];
    const perDay: number[] = [];
    for (let day = 30; day < 30 + Math.ceil(total / MAX_SESSION_WORDS); day++) {
      const overdue = new Set(listedWords(list, words).filter((w) => w.card!.reps === 1).map((w) => w.word));
      const { done, words: after } = practise(words, day);
      // Words learned meanwhile may be due again, but never push out the older ones.
      const old = done.filter((w) => overdue.has(w));
      seen.push(...old);
      perDay.push(done.length);
      words = after;
    }
    expect(Math.max(...perDay)).toBe(MAX_SESSION_WORDS);
    expect(new Set(seen).size).toBe(total);
    expect(seen).toHaveLength(total);
  });

  it("holds for words never reviewed too", () => {
    expect(stats(none, 0)).toEqual({ total, due: total, reviewedToday: 0, isNew: total, mastered: 0, forStart: 15 });
  });
});

describe("mastered words", () => {
  it("are those with an interval over 6 months, and they still come back", () => {
    let words = none;
    let day = 0;
    while ((words.cards.data?.interval ?? 0) <= MASTERED_WORD_DAYS) {
      expect(stats(words, day).mastered).toBe(0);
      words = review(words, "data", 90, day);
      day += words.cards.data!.interval;
    }
    expect(stats(words, day - 1).mastered).toBe(1);
    expect(queue(words, day)[0]!.word).toBe("data");
  });
});

describe("the Learner's own words", () => {
  const own = { word: "Kubernetes", tag: "it" as const };

  it("join the list and are reviewed like the others", () => {
    const words = addWord(none, list, own, onDay(0));
    expect(listedWords(list, words).at(-1)).toEqual({ ...own, own: true, card: null });
    expect(review(words, "Kubernetes", 90, 0).cards.kubernetes).toMatchObject({ reps: 1 });
    expect(addWord(words, list, { ...own, word: "kubernetes" }, onDay(1))).toBe(words);
    expect(addWord(none, list, { word: "Data", tag: "it" }, onDay(0))).toBe(none);
  });

  it("go with their reviews when removed", () => {
    const words = review(addWord(none, list, own, onDay(0)), own.word, 90, 0);
    expect(removeWord(words, list, "kubernetes")).toEqual(none);
  });

  it("can take a built-in word out, and bring it back with its reviews", () => {
    const reviewed = review(none, "data", 90, 0);
    const without = removeWord(reviewed, list, "data");
    expect(listedWords(list, without).some((w) => w.word === "data")).toBe(false);
    expect(removeWord(without, list, "data")).toBe(without);
    expect(addWord(without, list, { word: "data", tag: "everyday" }, onDay(5))).toEqual(reviewed);
    expect(removeWord(none, list, "nothing")).toBe(none);
  });

  it("get their pronunciation from the lexicon, written like the built-in ones", () => {
    expect(lexiconIpa("cache", lexicon)).toBe("kæʃ");
    expect(lexiconIpa("Deploy", lexicon)).toBe("dɪˈplɔɪ");
    expect(lexiconIpa("pull request", lexicon)).toBe("pʊl ɹɪˈkwɛst");
    expect(lexiconIpa("database", lexicon)).toBe("ˈdeɪtəˌbeɪs");
    expect(lexiconIpa("kubernetes", lexicon)).toBeUndefined();
  });
});

describe("what the app sends", () => {
  it("is a word of letters with a known tag", () => {
    expect(parseNewWord({ word: "  pull   request ", tag: "it" })).toEqual({ word: "pull request", tag: "it" });
    expect(parseNewWord({ word: "don’t", tag: "everyday" }).word).toBe("don't");
    for (const word of ["", "żółw", "<b>", "42", "a b c d e", "x".repeat(41), 7]) {
      expect(() => parseNewWord({ word, tag: "it" })).toThrow(InvalidSubmission);
    }
    expect(() => parseNewWord({ word: "data", tag: "work" })).toThrow(InvalidSubmission);
  });

  const attempt: Attempt = {
    schemaVersion: 1,
    referenceText: "data",
    recognizedText: "data",
    scores: { pronunciation: 60, accuracy: 72, fluency: 90, completeness: 100, prosody: null },
    words: [],
  };
  const body = (word: string, activity = "word-review") => ({ reviewId: "review-0001", word, attempts: [{ activity, audioSeconds: 2, attempt }] });

  it("can be a review of any built-in word, graded by its accuracy", () => {
    for (const { word } of list.words) expect(parseWordReview(body(word)).word).toBe(word);
    expect(wordScore(parseWordReview(body("data")))).toBe(72);
    expect(() => parseWordReview(body("data", "free-practice"))).toThrow(InvalidSubmission);
  });
});

describe("parseWords", () => {
  it("reads back what was stored, and refuses anything else", () => {
    const words = removeWord(review(addWord(none, list, { word: "deploy", tag: "it", ipa: "dɪˈplɔɪ" }, onDay(0)), "deploy", 70, 0), list, "data");
    expect(parseWords(JSON.parse(JSON.stringify(words)))).toEqual(words);
    for (const bad of [null, {}, { ...words, cards: { data: { due: "soon" } } }, { ...words, own: [{ word: "x" }] }]) expect(parseWords(bad)).toBeNull();
  });
});
