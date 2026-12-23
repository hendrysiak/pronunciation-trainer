import { describe, expect, it } from "vitest";
import {
  addDetections,
  addPracticeDay,
  dayStreak,
  InvalidSubmission,
  parsePracticeDay,
  parsePracticeDays,
  practiceDaysFromAttempts,
  type DaySummary,
} from "../src/index";

// December 2026: the 7th, 14th and 21st are Mondays.
const dec = (...days: number[]) => days.map((d) => `2026-12-${String(d).padStart(2, "0")}`);
const on = (day: number) => dec(day)[0]!;

describe("dayStreak", () => {
  it("counts days in a row, today included once it counts", () => {
    expect(dayStreak(dec(21, 22, 23), on(23))).toMatchObject({ length: 3, todayDone: true, endsToday: false });
    expect(dayStreak(dec(21, 22), on(23))).toMatchObject({ length: 2, todayDone: false, endsToday: false });
    expect(dayStreak([], on(23))).toMatchObject({ length: 0, todayDone: false, endsToday: false });
  });

  it("allows one day off a week, which adds nothing to the length", () => {
    expect(dayStreak(dec(14, 15, 17, 18, 19, 20, 21), on(21)).length).toBe(7);
    // One in each of two weeks.
    expect(dayStreak(dec(7, 8, 10, 11, 12, 13, 14, 15, 16, 18), on(18)).length).toBe(10);
  });

  it("breaks on the second day off in the same week", () => {
    // Off on the 15th and the 17th: only what came after the second one is left.
    expect(dayStreak(dec(14, 16, 18, 19), on(19)).length).toBe(3);
    expect(dayStreak(dec(14, 17, 18), on(18)).length).toBe(2);
  });

  it("takes Sunday and Monday off as one day in each week", () => {
    expect(dayStreak(dec(18, 19, 22), on(22)).length).toBe(3);
    expect(dayStreak(dec(18, 19), on(22))).toMatchObject({ length: 2, endsToday: true });
    expect(dayStreak(dec(18, 19), on(23)).length).toBe(0);
  });

  it("says when the streak ends without practice today", () => {
    expect(dayStreak(dec(21), on(23))).toMatchObject({ length: 1, endsToday: true });
    expect(dayStreak(dec(20), on(21)).endsToday).toBe(false);
  });

  it("shows the week from Monday to Sunday", () => {
    const states = (days: string[], today: number) => dayStreak(days, on(today)).week.map((d) => d.state);
    expect(dayStreak(dec(21), on(27)).week.map((d) => d.day)).toEqual(dec(21, 22, 23, 24, 25, 26, 27));
    expect(states(dec(21, 23), 24)).toEqual(["done", "off", "done", "open", "ahead", "ahead", "ahead"]);
    // Nothing before the first day of the streak was a day off.
    expect(states(dec(23), 23)).toEqual(["none", "none", "done", "ahead", "ahead", "ahead", "ahead"]);
  });

  it("goes over the end of a year", () => {
    expect(dayStreak(["2026-12-30", "2026-12-31", "2027-01-01"], "2027-01-01").length).toBe(3);
  });
});

describe("practice days", () => {
  const now = new Date("2026-12-23T23:30:00Z");

  it("takes days from the Attempts stored before: a round's worth of recordings, or 5 minutes", () => {
    const day = (attempts: number, audioSeconds: number): DaySummary => ({ attempts, audioSeconds, lastAt: "", items: addDetections([]) });
    const days = { "2026-12-20": day(12, 30), "2026-12-19": day(2, 300), "2026-12-18": day(11, 299) };
    expect(practiceDaysFromAttempts({ learnerId: "l", days })).toEqual({ learnerId: "l", schemaVersion: 1, days: dec(19, 20) });
  });

  it("adds a day once and keeps them in order", () => {
    const start = { learnerId: "l", schemaVersion: 1 as const, days: dec(20, 22) };
    expect(addPracticeDay(start, on(21)).days).toEqual(dec(20, 21, 22));
    expect(addPracticeDay(start, on(20))).toBe(start);
    expect(start.days).toEqual(dec(20, 22));
  });

  it("accepts the Learner's own day, which can be ahead of UTC, and late ones", () => {
    expect(parsePracticeDay({ day: on(24) }, now)).toBe(on(24));
    expect(parsePracticeDay({ day: "2026-11-23" }, now)).toBe("2026-11-23");
  });

  it.each([{ day: "2026-12-25" }, { day: "2026-11-22" }, { day: "2026-02-30" }, { day: "today" }, { day: "2026-12-23", more: 1 }, {}, null])("refuses %j", (body) => {
    expect(() => parsePracticeDay(body, now)).toThrow(InvalidSubmission);
  });

  it("reads stored days back, and nothing else", () => {
    const stored = { learnerId: "l", schemaVersion: 1, days: dec(20, 21) };
    expect(parsePracticeDays(stored)).toEqual(stored);
    expect(parsePracticeDays({ ...stored, days: ["2026-13-01"] })).toBeNull();
    expect(parsePracticeDays(null)).toBeNull();
  });
});
