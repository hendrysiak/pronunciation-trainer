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
  it("counts words a minute and the gaps of half a second or more", () => {
    // 4 words of 0.3 s and gaps of 0.1, 0.5 and 1.2 s: 3 s.
    expect(speechPace([said(0, 0.1, 0.5, 1.2)])).toEqual({ words: 4, seconds: 3, wordsPerMinute: 80, pauses: 2, pauseSeconds: 1.7 });
  });

  it("adds recordings up without the time between them", () => {
    const one = said(0, 0.1);
    expect(speechPace([one, [], one])).toEqual({ words: 4, seconds: 1.4, wordsPerMinute: 171, pauses: 0, pauseSeconds: 0 });
  });

  it("is null when there is too little to go by", () => {
    expect(speechPace([])).toBeNull();
    expect(speechPace([said(0)])).toBeNull();
  });
});
