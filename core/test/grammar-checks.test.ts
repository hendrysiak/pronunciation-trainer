import { describe, expect, it } from "vitest";
import {
  caughtMistakes,
  dueGrammarChecks,
  emptyGrammar,
  grammarForStart,
  grammarTargetViews,
  grammarTrend,
  InvalidSubmission,
  loadGrammarCatalogue,
  MAX_CAUGHT_MISTAKES,
  noGrammarTargets,
  parkedGrammar,
  parseGrammarTargetCheck,
  parseGrammarTargets,
  readGrammarExercise,
  recordGrammarCheck,
  shortRule,
  withGrammarDay,
  type ActiveGrammarTarget,
  type GrammarCounts,
  type GrammarRecord,
  type LearnerGrammar,
  type LearnerGrammarTargets,
} from "../src/index";
import grammarJson from "../../content/grammar-catalogue.v1.json" with { type: "json" };

const catalogue = loadGrammarCatalogue(grammarJson);
const at = (day: string) => new Date(`${day}T09:00:00.000Z`);
const START = "2026-01-05";
const after = (days: number) => at(new Date(Date.parse(START) + days * 86_400_000).toISOString().slice(0, 10));
const activeTarget = (code: string, last?: Date): ActiveGrammarTarget => ({
  code,
  rung: "recognise",
  since: at(START).toISOString(),
  sessions: last ? [{ id: `${code}-1`, at: last.toISOString(), rung: "recognise", correct: 5, total: 10, passed: false }] : [],
});
const finished = (more: Partial<LearnerGrammarTargets> = {}): LearnerGrammarTargets => ({
  ...noGrammarTargets("learner-1"),
  consolidating: [{ code: "GR1", since: at(START).toISOString(), lastSession: "session-1", passed: 0 }],
  ...more,
});

let n = 0;
function submission(right: number, code = "GR1") {
  const item = catalogue.items.find((i) => i.code === code)!;
  const { id: pattern, sample } = item.patterns.find((p) => p.kind === "correct")!;
  const exercise = readGrammarExercise(item, "say", { pattern, ...sample, why: "Tak mówi reguła, więc zmień formę." })!;
  const answers = Array.from({ length: 5 }, (_, i) => ({ exercise, answer: i < right ? exercise.answer : "", judged: null }));
  return parseGrammarTargetCheck({ id: `check-000${++n}`, code, answers }, catalogue);
}
const check = (t: LearnerGrammarTargets, right: number, now: Date, early = false) => recordGrammarCheck(t, { code: "GR1", early }, submission(right), now);
const due = (t: LearnerGrammarTargets, now: Date, days: LearnerGrammar["days"] = {}) => dueGrammarChecks(t, days, catalogue, now);

describe("Target Checks of Grammar Targets", () => {
  it("come after 1, 2, 4 and 8 weeks, then the Target is mastered and checked weekly", () => {
    let targets = finished();
    let day = 0;
    for (const weeks of [1, 2, 4, 8]) {
      expect(due(targets, after(day + weeks * 7 - 1))).toEqual([]);
      day += weeks * 7;
      expect(due(targets, after(day))).toMatchObject([{ code: "GR1", status: "consolidating", early: false }]);
      targets = check(targets, 4, after(day)).targets;
    }
    expect(targets.consolidating).toEqual([]);
    expect(targets.mastered.map((t) => t.code)).toEqual(["GR1"]);
    expect(due(targets, after(day + 6))).toEqual([]);
    expect(due(targets, after(day + 7))).toMatchObject([{ status: "mastered" }]);
    // Failing once starts the intervals again.
    const slipped = check(targets, 3, after(day + 7));
    expect(slipped.check).toMatchObject({ from: "mastered", to: "consolidating", score: 60, passed: false });
    expect(slipped.targets.consolidating).toMatchObject([{ code: "GR1", passed: 0 }]);
  });

  it("send a failed Target back to correcting in writing, when there is a place", () => {
    const { targets, check: result } = check(finished({ active: [activeTarget("GR2")] }), 3, after(7));
    expect(result).toMatchObject({ from: "consolidating", to: "active" });
    expect(targets.active.map((t) => [t.code, t.rung])).toEqual([["GR2", "recognise"], ["GR1", "correct"]]);
    expect(grammarTargetViews(catalogue, targets)[1]).toMatchObject({ demoted: true, isNew: false, waiting: false });

    const full = check(finished({ active: [activeTarget("GR2"), activeTarget("GR7")] }), 0, after(7)).targets;
    expect(full.demoted).toMatchObject([{ code: "GR1" }]);
    expect(grammarTargetViews(catalogue, full)[2]).toMatchObject({ code: "GR1", rung: "correct", demoted: true, waiting: true });
    expect(parseGrammarTargets(JSON.parse(JSON.stringify(full)))).toEqual(full);
  });

  it("come early when the error is back, and passing one starts the same interval again", () => {
    const targets = finished({ consolidating: [{ code: "GR1", since: at(START).toISOString(), passed: 2, checkedAt: after(21).toISOString() }] });
    const counts = (errors: number): GrammarCounts => ({ GR1: { errors, opportunities: 10, examples: [] } });
    const day = (d: number) => after(d).toISOString().slice(0, 10);
    expect(due(targets, after(30), { [day(10)]: counts(1), [day(25)]: counts(2) })).toEqual([]);
    expect(due(targets, after(30), { [day(10)]: counts(1), [day(25)]: counts(6) })).toMatchObject([{ code: "GR1", early: true, dueOn: day(30) }]);
    expect(check(targets, 5, after(30), true).targets.consolidating).toMatchObject([{ passed: 2, checkedAt: after(30).toISOString() }]);
  });

  it("are listed with their dates", () => {
    const targets = finished({ mastered: [{ code: "GR2", since: at(START).toISOString(), checkedAt: after(3).toISOString() }] });
    expect(parkedGrammar(targets, {}, catalogue, after(3))).toMatchObject({
      consolidating: [{ code: "GR1", checksPassed: 0, checkCount: 4, nextCheckOn: "2026-01-12" }],
      mastered: [{ code: "GR2", checkedOn: "2026-01-08" }],
      due: [],
    });
  });

  it("need five answers from the rung that is said aloud", () => {
    const ok = submission(5);
    expect(() => parseGrammarTargetCheck({ ...ok, answers: ok.answers.slice(1) }, catalogue)).toThrow(InvalidSubmission);
    expect(() => parseGrammarTargetCheck({ ...ok, answers: [...ok.answers, ok.answers[0]] }, catalogue)).toThrow(InvalidSubmission);
    expect(() => parseGrammarTargetCheck({ ...ok, code: "GR99" }, catalogue)).toThrow(InvalidSubmission);
  });
});

describe("the grammar step of 'Start'", () => {
  const start = (t: LearnerGrammarTargets, now: Date) => grammarForStart(t, due(t, now), now);

  it("is a due check, one a day, or else the Target practised longest ago", () => {
    const targets = finished({ active: [activeTarget("GR2", after(6)), activeTarget("GR7", after(5))] });
    expect(start(targets, after(6))).toEqual({ kind: "practice", code: "GR7" });
    expect(start({ ...targets, active: [...targets.active.slice(0, 1), activeTarget("GR9")] }, after(6))).toEqual({ kind: "practice", code: "GR9" });
    expect(start(targets, after(7))).toMatchObject({ kind: "check", check: { code: "GR1" } });
    const two = { ...targets, consolidating: [...targets.consolidating, { code: "GR3", since: at(START).toISOString(), passed: 0 }] };
    expect(start(check(two, 5, after(7)).targets, after(7))).toEqual({ kind: "practice", code: "GR7" });
  });

  it("is nothing without Targets", () => {
    expect(start(noGrammarTargets("learner-1"), after(0))).toBeNull();
  });
});

describe("errors caught in a conversation", () => {
  const mistake = (sentence: string, corrected: string) => ({ sentence, corrected });
  const counts = (examples: Record<string, { sentence: string; corrected: string }[]>): GrammarCounts =>
    Object.fromEntries(Object.entries(examples).map(([code, list]) => [code, { errors: list.length, opportunities: list.length, examples: list }]));

  it("become exercises, the most important first, each sentence once", () => {
    const twice = "I work here since five years";
    const found = caughtMistakes(catalogue, counts({
      GR8: [mistake(twice, "I work here for five years")],
      GR2: [mistake(twice, "I've worked here since five years"), mistake("I know him for years", "I've known him for years")],
      GR1: [mistake("I have seen him yesterday", "I saw him yesterday")],
    }));
    expect(found.map((m) => [m.code, m.exercise.prompt])).toEqual([["GR1", "I have seen him yesterday"], ["GR2", twice], ["GR2", "I know him for years"]]);
    expect(found[0]!.exercise).toMatchObject({ kind: "correct", answer: "I saw him yesterday" });
  });

  it("leave out what makes no exercise, and stop at 5", () => {
    const long = "word ".repeat(60);
    expect(caughtMistakes(catalogue, counts({ GR1: [mistake(long, `${long} more`), mistake("Same.", "same")] }))).toEqual([]);
    expect(caughtMistakes(catalogue, {})).toEqual([]);
    const many = Array.from({ length: 9 }, (_, i) => mistake(`I have met ${i} yesterday`, `I met ${i} yesterday`));
    expect(caughtMistakes(catalogue, counts({ GR1: many }))).toHaveLength(MAX_CAUGHT_MISTAKES);
  });

  it("work for every item of the catalogue, with a short rule in Polish", () => {
    for (const { code, explanation } of catalogue.items) {
      expect(caughtMistakes(catalogue, counts({ [code]: [mistake("This is wrong", "This is right")] })), code).toHaveLength(1);
      expect(explanation.startsWith(shortRule(explanation)), code).toBe(true);
    }
  });
});

describe("the Grammar Profile trend", () => {
  const record = (day: string, items: Record<string, [errors: number, opportunities: number]>): GrammarRecord => ({
    id: `record-${day}`,
    learnerId: "learner-1",
    schemaVersion: 1,
    createdAt: `${day}T09:00:00.000Z`,
    source: "conversation",
    catalogueVersion: 1,
    items: Object.fromEntries(Object.entries(items).map(([code, [errors, opportunities]]) => [code, { errors, opportunities, examples: [] }])),
  });
  const grammar = (...records: GrammarRecord[]) => records.reduce((g, r) => withGrammarDay(g, r.createdAt.slice(0, 10), [r]), emptyGrammar("learner-1"));

  it("compares 4-week periods, the current one last, and calls only a clear change a change", () => {
    const g = grammar(record("2026-01-10", { GR1: [15, 20], GR2: [4, 20], GR3: [1, 2] }), record("2026-02-20", { GR1: [4, 20], GR2: [5, 20], GR3: [0, 2] }));
    const { periods, total, items } = grammarTrend(catalogue, g, at("2026-02-20"));
    expect(periods).toEqual([{ from: "2025-12-27", to: "2026-01-23" }, { from: "2026-01-24", to: "2026-02-20" }]);
    expect(items.map((i) => [i.code, i.points.map((p) => p.rate), i.change])).toEqual([["GR1", [0.75, 0.2], "better"], ["GR2", [0.2, 0.25], "no-change"]]);
    expect(total.points.map((p) => [p.errors, p.opportunities])).toEqual([[20, 42], [9, 42]]);
    expect(total.change).toBe("better");
  });

  it("compares over a period without enough data, and says nothing without two", () => {
    const g = grammar(record("2025-12-01", { GR1: [1, 20] }), record("2026-02-20", { GR1: [15, 20] }));
    const trend = grammarTrend(catalogue, g, at("2026-02-20"));
    expect(trend.items[0]).toMatchObject({ points: [{ rate: 0.05 }, { rate: null, opportunities: 0 }, { rate: 0.75 }], change: "worse" });
    expect(grammarTrend(catalogue, g, at("2026-03-25")).items[0]!.change).toBeNull();
    expect(grammarTrend(catalogue, emptyGrammar("learner-1"), at("2026-02-20"))).toEqual({ periods: [], total: { points: [], change: null }, items: [] });
  });

  it("is all the document keeps: older days are left out", () => {
    const g = grammar(record("2025-09-05", { GR1: [1, 5] }), record("2025-09-06", { GR1: [1, 5] }), record("2026-02-20", { GR1: [1, 5] }));
    expect(Object.keys(g.days)).toEqual(["2025-09-06", "2026-02-20"]);
    expect(grammarTrend(catalogue, g, at("2026-02-20")).periods).toHaveLength(6);
  });
});
