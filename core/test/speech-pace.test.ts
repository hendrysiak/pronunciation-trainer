import { describe, expect, it } from "vitest";
import { speechPace, spokenWords } from "../src/index";
import deploy from "./fixtures/azure-real-deploy.json";

/** Words of 0.3 s, each after the given gap. */
function said(...gaps: number[]) {
  let at = 1;
  return gaps.map((gap) => {
    const start = at + gap;
    at = start + 0.3;
    return { start, end: at };
  });
}

describe("spokenWords", () => {
  it("reads the times of a real recording, without the skipped words", () => {
    const timings = spokenWords(deploy);
    expect(timings).toHaveLength(6);
    expect(timings[0]).toEqual({ start: 0.05, end: 0.35 });
    expect(timings.every((t, i) => t.end > t.start && (i === 0 || t.start >= timings[i - 1]!.end))).toBe(true);
  });

  it("is empty for a result without times", () => {
    for (const raw of [null, {}, { NBest: [] }, { NBest: [{ Words: [{ Word: "hi" }] }] }]) expect(spokenWords(raw)).toEqual([]);
  });
});

describe("speechPace", () => {
  const steady = (words: number) => said(...Array.from({ length: words }, (_, i) => (i === 0 ? 0 : 0.1)));

  it("counts words a minute and the gaps of half a second or more", () => {
    // 10 words of 0.3 s, 6 gaps of 0.1 s, and gaps of 0.4, 0.5 and 1.5 s: 6 s.
    const words = said(0, 0.1, 0.1, 0.4, 0.1, 0.5, 0.1, 1.5, 0.1, 0.1);
    expect(speechPace([words])).toEqual({ words: 10, seconds: 6, wordsPerMinute: 100, pauses: 2, pauseSeconds: 2 });
  });

  it("adds recordings up without the time between them", () => {
    // Each: 5 words of 0.3 s and 4 gaps of 0.1 s.
    expect(speechPace([steady(5), [], steady(5)])).toEqual({ words: 10, seconds: 3.8, wordsPerMinute: 158, pauses: 0, pauseSeconds: 0 });
  });

  it("is null when there is too little to go by", () => {
    expect(speechPace([])).toBeNull();
    expect(speechPace([steady(9)])).toBeNull();
  });
});
