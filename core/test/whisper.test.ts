import { describe, expect, it } from "vitest";
import { defaultSettings, freshWordErrors, recordingSlot, wordErrors, type DiagnosisSummary, type RecordingSlot } from "../src/index";

describe("wordErrors", () => {
  it("counts replaced, missing and added words against the text", () => {
    expect(wordErrors("Pete fixed the bug", "Pete fixed the bug.")).toEqual({ errors: 0, words: 4 });
    expect(wordErrors("Pete fixed the bug", "Pit fixed the bug")).toEqual({ errors: 1, words: 4 });
    expect(wordErrors("Pete fixed the bug", "Pete fixed bug")).toEqual({ errors: 1, words: 4 });
    expect(wordErrors("Pete fixed the bug", "Pete has fixed the big bug")).toEqual({ errors: 2, words: 4 });
    expect(wordErrors("Pete fixed the bug", "")).toEqual({ errors: 4, words: 4 });
  });

  it("does not count spelling choices as errors", () => {
    expect(wordErrors("We don't roll back.", "we DON’T rollback")).toEqual({ errors: 0, words: 4 });
    expect(wordErrors("A rollback of the back-end", "A roll-back of the back end").errors).toBe(0);
    expect(wordErrors("It took twenty five minutes, okay?", "It took 25 minutes, OK?").errors).toBe(0);
    expect(wordErrors("one thousand two hundred users, ten percent", "1,200 users, 10%").errors).toBe(0);
  });
});

describe("freshWordErrors", () => {
  it("adds up the checked chunks, and is null when none was checked", () => {
    const check = (index: number, errors: number, words: number) => ({ index, transcript: "", errors, words });
    expect(freshWordErrors({ freshChecks: [check(0, 1, 15), check(2, 2, 10)] })).toEqual({ errors: 3, words: 25 });
    expect(freshWordErrors({ freshChecks: [] })).toBeNull();
  });
});

describe("recordingSlot", () => {
  const done = (day: string, recording: RecordingSlot | null = null, completed = true): DiagnosisSummary => ({
    id: day,
    createdAt: `${day}T08:00:00.000Z`,
    completedAt: completed ? `${day}T08:15:00.000Z` : null,
    passageVersion: 1,
    recording,
    whisper: null,
    answers: null,
    results: null,
  });
  const slot = (diagnoses: DiagnosisSummary[], day: string, keepRecordings = true, stored = diagnoses.map((d) => d.id)) =>
    recordingSlot({ diagnoses, settings: { ...defaultSettings(), keepRecordings } }, new Set(stored), new Date(`${day}T09:00:00.000Z`));

  it("keeps the first diagnosis, and the second only if the first kept none", () => {
    expect(slot([], "2026-12-22")).toBe("baseline");
    expect(slot([done("2026-12-20", "baseline", false)], "2026-12-22")).toBe("baseline");
    expect(slot([done("2026-12-20", "baseline")], "2026-12-22")).toBeNull();
    expect(slot([done("2026-12-20")], "2026-12-22")).toBe("baseline");
    expect(slot([done("2026-12-20"), done("2026-12-21")], "2026-12-22")).toBeNull();
  });

  it("keeps one more, the first diagnosis six months after the first", () => {
    const baseline = [done("2026-12-20", "baseline"), done("2026-12-22")];
    expect(slot(baseline, "2027-06-19")).toBeNull();
    expect(slot(baseline, "2027-06-21")).toBe("six-month");
    expect(slot([...baseline, done("2027-06-21", "six-month")], "2027-07-19")).toBeNull();
  });

  it("tries again when the audio never reached the data repo", () => {
    expect(slot([done("2026-12-20", "baseline")], "2026-12-22", true, [])).toBe("baseline");
  });

  it("keeps none after opting out", () => {
    expect(slot([], "2026-12-22", false)).toBeNull();
  });
});
