import { describe, expect, it } from "vitest";
import {
  emptyPhrases,
  InvalidSubmission,
  listedPhrases,
  loadPhraseSets,
  loadRangeCatalogue,
  loadGrammarCatalogue,
  MAX_SUGGEST_DUE,
  parsePhraseCheck,
  parsePhrases,
  parsePhraseSetChoice,
  phraseGrade,
  phraseHint,
  phraseQueue,
  phraseSetItem,
  phraseStats,
  readPhraseCheck,
  reviewPhrase,
  reviewUsedPhrases,
  takePhraseSet,
  type LearnerPhrases,
  type PhraseResult,
} from "../src/index";
import grammarJson from "../../content/grammar-catalogue.v1.json" with { type: "json" };
import phraseSetsJson from "../../content/phrase-sets.v1.json" with { type: "json" };
import rangeJson from "../../content/range-catalogue.v1.json" with { type: "json" };

const sets = loadPhraseSets(phraseSetsJson, loadRangeCatalogue(rangeJson, loadGrammarCatalogue(grammarJson)));
const none = emptyPhrases("learner-1");
const onDay = (n: number) => new Date(Date.parse("2027-06-01T10:00:00Z") + n * 86_400_000);
const dayKey = (n: number) => onDay(n).toISOString().slice(0, 10);

let reviews = 0;
const review = (phrases: LearnerPhrases, code: string, result: PhraseResult, n: number, hinted = false) =>
  reviewPhrase(phrases, sets, { id: `review-${++reviews}`, code, grade: phraseGrade(result, hinted) }, onDay(n));
const take = (count: number) => sets.sets.slice(0, count).reduce((p, s) => takePhraseSet(p, s.code, onDay(0)), none);
/** Takes sets and reviews every item on day 0. */
const learned = (count: number, result: PhraseResult) => listedPhrases(sets, take(count)).reduce((p, { item }) => review(p, item.code, result, 0), take(count));

describe("phraseGrade", () => {
  it("brings a phrase back later the better it was recalled, and a missing one the next day", () => {
    // From a second review, where the grades part most clearly.
    const interval = (result: PhraseResult, hinted: boolean) => review(review(take(1), "PV1", "correct", 0), "PV1", result, 3, hinted).cards.PV1!.interval;
    expect(interval("correct", false)).toBeGreaterThan(interval("almost", false));
    expect(interval("correct", true)).toBe(interval("almost", false));
    expect(interval("almost", false)).toBeGreaterThan(interval("missing", false));
    expect(review(take(1), "PV1", "missing", 0).cards.PV1).toMatchObject({ due: dayKey(1), interval: 1 });
  });
});

describe("reviewPhrase", () => {
  it("counts only the first try of a day, and only items of a set that was taken", () => {
    const first = review(take(1), "PV1", "missing", 0);
    expect(review(first, "PV1", "correct", 0)).toBe(first);
    expect(review(first, "PV6", "correct", 0)).toBe(first);
  });
});

describe("phraseQueue", () => {
  it("has the most overdue first, then items never said, and nothing that is not due", () => {
    let phrases = take(1);
    phrases = review(phrases, "PV2", "missing", 1);
    phrases = review(phrases, "PV3", "missing", 0);
    phrases = review(phrases, "PV1", "correct", 2);
    expect(phraseQueue(listedPhrases(sets, phrases), onDay(2)).map((p) => p.item.code)).toEqual(["PV3", "PV2", "PV4", "PV5"]);
  });
});

describe("phraseStats", () => {
  it("suggests the most useful set first, and the next one only after the last was said", () => {
    expect(phraseStats(sets, none, onDay(0)).suggested?.code).toBe("PS1");
    expect(phraseStats(sets, take(1), onDay(0))).toMatchObject({ total: 5, due: 5, suggested: null });
    expect(phraseStats(sets, learned(1, "correct"), onDay(0))).toMatchObject({ due: 0, suggested: { code: "PS2" } });
  });

  it("stops suggesting when more than 10 reviews are due, but any set can still be taken", () => {
    expect(phraseStats(sets, learned(2, "missing"), onDay(1))).toMatchObject({ due: MAX_SUGGEST_DUE, suggested: { code: "PS3" } });
    const backlog = learned(3, "missing");
    const stats = phraseStats(sets, backlog, onDay(1));
    expect(stats).toMatchObject({ due: 15, suggested: null });
    expect(stats.left).toHaveLength(sets.sets.length - 3);
    expect(listedPhrases(sets, takePhraseSet(backlog, "PS9", onDay(1)))).toHaveLength(20);
  });

  it("has nothing to suggest when every set is taken", () => {
    expect(phraseStats(sets, learned(sets.sets.length, "correct"), onDay(0))).toMatchObject({ left: [], suggested: null });
  });
});

describe("takePhraseSet", () => {
  it("changes nothing for a set taken before", () => {
    const taken = take(1);
    expect(takePhraseSet(taken, "PS1", onDay(5))).toBe(taken);
  });
});

describe("phraseHint", () => {
  it("shows only the first letters", () => {
    expect(phraseHint("figure out")).toBe("f····· o··");
    expect(phraseHint("get on somebody's nerves")).toBe("g·· o· s········· n·····");
    for (const { items } of sets.sets) for (const { phrase } of items) expect(phraseHint(phrase)).not.toMatch(/\p{L}{2}/u);
  });
});

describe("readPhraseCheck", () => {
  const item = phraseSetItem(sets, "PV1");
  const said = "We'll figure out it tomorrow";
  const answer = { code: "PV1", result: "almost", corrected: "We'll figure it out tomorrow.", feedback: "Zaimek „it” wchodzi do środka." };

  it("reads a check", () => {
    expect(readPhraseCheck(answer, item, said)).toEqual({ result: "almost", corrected: answer.corrected, feedback: answer.feedback });
  });

  it("drops a check of another item, or one that does not say what is wrong", () => {
    expect(readPhraseCheck({ ...answer, code: "PV2" }, item, said)).toBeNull();
    expect(readPhraseCheck({ ...answer, code: "XX1" }, item, said)).toBeNull();
    expect(readPhraseCheck({ ...answer, result: "perfect" }, item, said)).toBeNull();
    expect(readPhraseCheck({ ...answer, corrected: said, feedback: "" }, item, said)).toBeNull();
    expect(readPhraseCheck(null, item, said)).toBeNull();
  });

  it("leaves out a correction that changes no word", () => {
    expect(readPhraseCheck({ ...answer, result: "correct", corrected: "We'll figure out it, tomorrow!", feedback: "" }, item, said)).toEqual({ result: "correct", corrected: "", feedback: "" });
  });
});

describe("the requests", () => {
  it("are refused with an unknown code, field or a text that is too long", () => {
    const check = { id: "review-0001", code: "PV1", sentence: " I figured it out. ", hinted: false };
    expect(parsePhraseCheck(check, sets)).toMatchObject({ item: { phrase: "figure out" }, sentence: "I figured it out." });
    for (const bad of [{ ...check, code: "PV999" }, { ...check, id: "x" }, { ...check, sentence: "a".repeat(801) }, { ...check, hinted: 1 }, { ...check, audio: "" }]) {
      expect(() => parsePhraseCheck(bad, sets)).toThrow(InvalidSubmission);
    }
    expect(parsePhraseSetChoice({ code: "PS2" }, sets)).toBe("PS2");
    expect(() => parsePhraseSetChoice({ code: "PV1" }, sets)).toThrow(InvalidSubmission);
  });
});

describe("parsePhrases", () => {
  it("reads what was stored and refuses anything else", () => {
    const stored = learned(1, "almost");
    expect(parsePhrases(JSON.parse(JSON.stringify(stored)))).toEqual(stored);
    expect(parsePhrases({ ...stored, cards: { PV1: { due: "soon" } } })).toBeNull();
    expect(parsePhrases({ ...stored, sets: ["PS1"] })).toBeNull();
    expect(parsePhrases(null)).toBeNull();
  });
});

describe("reviewUsedPhrases", () => {
  const talk = (n: number, ...codes: string[]) => ({ id: `talk-${n}`, createdAt: onDay(n).toISOString(), phrases: codes.map((code) => ({ code })) });

  it("counts a correct use in a conversation as a good review, and leaves an item not used as it is", () => {
    const before = learned(1, "correct");
    const [used, notUsed] = sets.sets[0]!.items.map((i) => i.code) as [string, string];
    const after = reviewUsedPhrases(before, sets, talk(5, used));
    expect(after.cards[used]).toEqual({ ...review(before, used, "correct", 5).cards[used], lastReview: "talk-5" });
    expect(after.cards[used]!.due > before.cards[used]!.due).toBe(true);
    expect(after.cards[notUsed]).toBe(before.cards[notUsed]);
    expect(reviewUsedPhrases(before, sets, talk(5))).toBe(before);
  });

  it("counts it once when the conversation is sent again, or arrives after a later review", () => {
    const code = sets.sets[0]!.items[0]!.code;
    const after = reviewUsedPhrases(learned(1, "correct"), sets, talk(5, code));
    expect(reviewUsedPhrases(after, sets, talk(5, code))).toBe(after);
    expect(reviewUsedPhrases(after, sets, talk(3, code))).toBe(after);
  });
});
