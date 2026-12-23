import { describe, expect, it } from "vitest";
import { addReadingCheck, addReadingReport, currentBook, emptyReading, extraOffers, emptySpeaking, InvalidSubmission, parseReading, parseReadingReport, readableWords, readingStats, type ReadingReport } from "../src/index";

const now = new Date("2026-12-23T20:00:00.000Z");
const report = (id: number, over: Partial<ReadingReport> = {}): ReadingReport => ({ id: `report-000${id}`, day: "2026-12-23", book: "gutenberg-1", chapter: 3, paragraph: 7, seconds: 300, words: 900, exercise: null, ...over });

describe("the reading log", () => {
  it("adds up time and words once per report and remembers the place", () => {
    let r = addReadingReport(emptyReading("learner-1"), report(1), now);
    expect(addReadingReport(r, report(1), now)).toBe(r);
    r = addReadingReport(r, report(2, { chapter: 4, paragraph: 0, seconds: 60, words: 100 }), now);
    expect(currentBook(r)).toEqual({ id: "gutenberg-1", chapter: 4, paragraph: 0, at: now.toISOString(), seconds: 360, words: 1000 });
    r = addReadingReport(r, report(3, { day: "2026-12-10", book: "epub-2" }), new Date("2026-12-23T21:00:00Z"));
    expect(currentBook(r)!.id).toBe("epub-2");
    r = addReadingCheck(r, { id: "check-0001", book: "epub-2", chapter: 0 }, [{ correct: true, feedback: "" }, { correct: false, feedback: "" }], now);
    expect(readingStats(r, "2026-12-23")).toEqual({ week: { seconds: 360, words: 1000 }, total: { seconds: 660, words: 1900 }, checks: { count: 1, correct: 1, total: 2 } });
    expect(parseReading(JSON.parse(JSON.stringify(r)))).toEqual(r);
    expect(parseReading({ ...r, days: { x: 1 } })).toBeNull();
  });

  it("refuses days far away and negative time", () => {
    expect(parseReadingReport(report(1, { day: "2026-12-24" }), now).day).toBe("2026-12-24");
    expect(() => parseReadingReport(report(1, { day: "2026-10-01" }), now)).toThrow(InvalidSubmission);
    expect(() => parseReadingReport(report(1, { seconds: -1 }), now)).toThrow(InvalidSubmission);
  });

  it("does not count skimmed words", () => {
    expect(readableWords(3000, 30)).toBe(200);
    expect(readableWords(50, 30)).toBe(50);
  });
});

describe("a book in the daily plan", () => {
  const offers = (reading: ReturnType<typeof emptyReading> | null) => extraOffers({ phrases: null, speaking: emptySpeaking("l"), reading, now }).map((o) => o.exercise);
  it("is offered only when one is being read, with the two exercises by turns", () => {
    expect(offers(null)).not.toContain("book-aloud");
    expect(offers(emptyReading("l"))).not.toContain("book-aloud");
    const read = addReadingReport(emptyReading("l"), report(1), now);
    expect(offers(read)).toContain("book-aloud");
    const after = offers(addReadingReport(read, report(2, { exercise: "aloud" }), now));
    expect(after.at(-1)).toBe("book-shadowing");
    expect(after).not.toContain("book-aloud");
  });
});
