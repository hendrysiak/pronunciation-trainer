import { describe, expect, it } from "vitest";
import {
  closedVerdict,
  grammarProfile,
  grammarSessionCounts,
  grammarTargetViews,
  InvalidSubmission,
  loadGrammarCatalogue,
  noGrammarTargets,
  parseGrammarPractice,
  parseGrammarTargets,
  readGrammarExercise,
  readGrammarExercises,
  recordGrammarSession,
  rungPatterns,
  scoreGrammarSession,
  selectGrammarTargets,
  withGrammarDay,
  emptyGrammar,
  type GrammarExercise,
  type GrammarSession,
  type LearnerGrammarTargets,
} from "../src/index";
import grammarJson from "../../content/grammar-catalogue.v1.json" with { type: "json" };

const catalogue = loadGrammarCatalogue(grammarJson);
const item = (code: string) => catalogue.items.find((i) => i.code === code)!;
const NOW = new Date("2026-12-23T09:00:00.000Z");
const WHY = "„Yesterday” to zakończony czas, więc potrzebny jest past simple.";
const RUNGS = ["recognise", "correct"] as const;

/** A profile with these errors out of 5 chances per item. */
function profile(errors: Record<string, number>, opportunities = 5) {
  const items = Object.fromEntries(Object.entries(errors).map(([code, n]) => [code, { errors: n, opportunities, examples: [] }]));
  const record = { id: "check-001", learnerId: "learner-1", schemaVersion: 1, createdAt: NOW.toISOString(), source: "check", catalogueVersion: 1, items } as const;
  return grammarProfile(catalogue, withGrammarDay(emptyGrammar("learner-1"), "2026-12-23", [record]), NOW);
}
const pick = (errors: Record<string, number>, from = noGrammarTargets("learner-1")) => selectGrammarTargets(from, profile(errors), NOW);
const active = (t: LearnerGrammarTargets) => t.active.map((a) => `${a.code} ${a.rung}`);

let n = 0;
const session = (rung: GrammarSession["rung"], passed: boolean): GrammarSession => ({ id: `session-${++n}`, at: NOW.toISOString(), rung, correct: passed ? 8 : 7, total: 10, passed });
const practise = (t: LearnerGrammarTargets, code: string, rung: GrammarSession["rung"], ...passed: boolean[]) =>
  passed.reduce((all, p) => recordGrammarSession(all, code, session(rung, p)).targets, t);

describe("selecting Grammar Targets", () => {
  it("picks the first 2 of the profile by priority × frequency", () => {
    expect(active(pick({ GR1: 2, GR7: 5, GR17: 5, GR2: 4 }))).toEqual(["GR2 recognise", "GR7 recognise"]);
  });

  it("leaves out items without errors or without enough data", () => {
    expect(active(pick({ GR1: 0, GR16: 1 }))).toEqual(["GR16 recognise"]);
    const targets = noGrammarTargets("learner-1");
    expect(selectGrammarTargets(targets, profile({ GR1: 4 }, 4), NOW)).toBe(targets);
  });

  it("keeps the Targets there are, however the profile changes", () => {
    const first = pick({ GR16: 1, GR17: 1 });
    expect(pick({ GR1: 5, GR2: 5 }, first)).toBe(first);
  });
});

describe("promotion", () => {
  it("moves up after two passed sessions in a row, counted per rung", () => {
    const start = pick({ GR1: 5 });
    expect(active(practise(start, "GR1", "recognise", true, false, true))).toEqual(["GR1 recognise"]);
    const second = practise(start, "GR1", "recognise", true, false, true, true);
    expect(active(second)).toEqual(["GR1 correct"]);
    expect(grammarTargetViews(catalogue, second)[0]).toMatchObject({ rungNumber: 2, passedInARow: 0, last: null, isNew: false });
    expect(active(practise(second, "GR1", "correct", true))).toEqual(["GR1 correct"]);
  });

  it("waits past the written rungs, so the next error gets its place, and is not picked again", () => {
    const start = pick({ GR1: 5, GR2: 4 });
    const before = practise(practise(start, "GR1", "recognise", true, true), "GR1", "correct", true);
    const { targets, promotion } = recordGrammarSession(before, "GR1", session("correct", true));
    expect(promotion).toEqual({ code: "GR1", from: "correct", to: "say" });
    expect(targets.waiting.map((t) => t.code)).toEqual(["GR1"]);
    expect(active(pick({ GR1: 5, GR2: 4, GR7: 3 }, targets))).toEqual(["GR2 recognise", "GR7 recognise"]);
    expect(grammarTargetViews(catalogue, targets).map((v) => [v.code, v.waiting])).toEqual([["GR2", false], ["GR1", true]]);
  });

  it("counts a session once, and none of a rung the Target has left", () => {
    const start = pick({ GR1: 5 });
    const s = session("recognise", true);
    const once = recordGrammarSession(start, "GR1", s).targets;
    expect(recordGrammarSession(once, "GR1", s)).toEqual({ targets: once, promotion: null });
    expect(recordGrammarSession(once, "GR1", session("correct", true)).targets).toBe(once);
    expect(recordGrammarSession(once, "GR9", session("recognise", true)).targets).toBe(once);
  });

  it("is read back as stored, and nothing else is", () => {
    const targets = practise(pick({ GR1: 5 }), "GR1", "recognise", true);
    expect(parseGrammarTargets(JSON.parse(JSON.stringify(targets)))).toEqual(targets);
    expect(parseGrammarTargets({ ...targets, active: [{ code: "GR1" }] })).toBeNull();
    expect(parseGrammarTargets(null)).toBeNull();
  });
});

const choice = { pattern: "tense-choice", prompt: "She ___ the ticket yesterday.", cue: "", options: ["has closed", "closed"], answer: "closed", accept: [], why: WHY };
const gap = { pattern: "tense-gap", prompt: "We ___ (deploy) it yesterday.", cue: "", options: [], answer: "deployed", accept: [], why: WHY };
const correct = { pattern: "tense-correct", prompt: "I have called him yesterday.", cue: "", options: [], answer: "I called him yesterday.", accept: [], why: WHY };
const cued = { pattern: "duration-transform", prompt: "I bought this car two years ago.", cue: "for", options: [], answer: "I've had this car for two years.", accept: ["I have had this car for two years."], why: WHY };

describe("generated exercises", () => {
  it("has patterns for both written rungs of every item, and accepts their samples", () => {
    for (const i of catalogue.items) {
      for (const rung of RUNGS) {
        const patterns = rungPatterns(i, rung);
        expect(patterns.length, `${i.code} ${rung}`).toBeGreaterThan(0);
        for (const p of patterns) expect(readGrammarExercise(i, rung, { ...p.sample, pattern: p.id, why: WHY }), `${i.code} ${p.id}`).not.toBeNull();
      }
    }
  });

  it("reads one that matches its pattern, and reads its own result again", () => {
    const read = readGrammarExercise(item("GR1"), "recognise", choice)!;
    expect(read).toEqual({ pattern: "tense-choice", kind: "choice", instruction: "Pick the form that fits.", prompt: choice.prompt, options: ["closed", "has closed"], answer: "closed", why: WHY });
    expect(readGrammarExercise(item("GR1"), "recognise", read)).toEqual(read);
    expect(readGrammarExercise(item("GR2"), "correct", cued)).toMatchObject({ cue: "for", accept: cued.accept });
    // A fixed set keeps the catalogue's order.
    const article = { ...choice, pattern: "a-an-choice", prompt: "She is ___ engineer.", options: ["—", "the", "an", "a"], answer: "an" };
    expect(readGrammarExercise(item("GR5"), "recognise", article)!.options).toEqual(["a", "an", "the", "—"]);
  });

  it.each([
    ["no gap", "GR1", "recognise", { ...choice, prompt: "She closed the ticket yesterday." }],
    ["two gaps", "GR1", "recognise", { ...choice, prompt: "She ___ the ___ yesterday." }],
    ["an answer that is not an option", "GR1", "recognise", { ...choice, answer: "was closing" }],
    ["two right options", "GR1", "recognise", { ...choice, accept: ["has closed"] }],
    ["one option", "GR1", "recognise", { ...choice, options: ["closed"] }],
    ["an unknown pattern", "GR1", "recognise", { ...choice, pattern: "something" }],
    ["another item's pattern", "GR2", "recognise", choice],
    ["another rung's pattern", "GR1", "correct", choice],
    ["no reason", "GR1", "recognise", { ...choice, why: " " }],
    ["a reason in English", "GR1", "recognise", { ...choice, why: "Yesterday is a finished time." }],
    ["no verb in brackets", "GR1", "correct", { ...gap, prompt: "We ___ it yesterday." }],
    ["nothing to correct", "GR1", "correct", { ...correct, answer: "I have called him yesterday!" }],
    ["a cue missing from the sample answer", "GR2", "correct", { ...cued, answer: "I've had this car since 2024." }],
    ["a cue missing from another answer", "GR2", "correct", { ...cued, accept: ["I've had it since 2024."] }],
    ["no cue", "GR2", "correct", { ...cued, cue: "" }],
    ["not an object", "GR1", "recognise", null],
  ] as const)("rejects %s", (_, code, rung, value) => {
    expect(readGrammarExercise(item(code), rung, value)).toBeNull();
  });

  it("drops repeats, of the catalogue's samples too", () => {
    const sample = { ...choice, ...item("GR1").patterns[0]!.sample, options: ["has crashed", "crashed"] };
    const items = [choice, { ...choice, prompt: "She ___ the ticket YESTERDAY" }, sample];
    const read = readGrammarExercises(item("GR1"), "recognise", { items });
    expect(read).toHaveLength(1);
    expect(readGrammarExercises(item("GR1"), "recognise", { items }, read)).toEqual([]);
    expect(readGrammarExercises(item("GR1"), "recognise", "nothing")).toEqual([]);
  });
});

describe("scoring", () => {
  const read = (code: string, value: object): GrammarExercise => readGrammarExercise(item(code), "correct", value)!;

  it("settles what the exercise tells, and leaves the rest to Claude", () => {
    const e = read("GR1", correct);
    expect(closedVerdict(e, " i called him yesterday ")).toBe(true);
    expect(closedVerdict(e, "")).toBe(false);
    expect(closedVerdict(e, "I have called him yesterday")).toBe(false);
    expect(closedVerdict(e, "Yesterday I called him.")).toBeNull();
    expect(closedVerdict(read("GR2", cued), "I’ve had this car for two years")).toBe(true);
    expect(closedVerdict(readGrammarExercise(item("GR1"), "recognise", choice)!, "has closed")).toBe(false);
  });

  const body = (answers: [answer: string, judged: boolean | null][]) => ({
    id: "session-0001",
    code: "GR1",
    rung: "correct",
    answers: answers.map(([answer, judged]) => ({ exercise: read("GR1", correct), answer, judged })),
  });
  const right: [string, null] = ["I called him yesterday.", null];

  it("passes at 80%, with Claude's verdicts for open answers", () => {
    const passed = parseGrammarPractice(body([right, right, right, ["Yesterday I called him.", true], ["I call him yesterday.", false]]), catalogue);
    expect(scoreGrammarSession(passed, NOW)).toEqual({ id: "session-0001", at: NOW.toISOString(), rung: "correct", correct: 4, total: 5, passed: true });
    const failed = parseGrammarPractice(body([right, right, right, right, ["", null], ["", null]]), catalogue);
    expect(scoreGrammarSession(failed, NOW)).toMatchObject({ correct: 4, total: 6, passed: false });
  });

  it("does not let a verdict overrule the exercise", () => {
    const all = parseGrammarPractice(body([right, right, right, ["I called him yesterday.", false], ["", true]]), catalogue);
    expect(scoreGrammarSession(all, NOW).correct).toBe(4);
  });

  it("counts written errors for the Grammar Profile", () => {
    const all = parseGrammarPractice(body([right, right, right, ["I call him yesterday.", false], ["", null]]), catalogue);
    expect(grammarSessionCounts(all)).toEqual({ GR1: { errors: 2, opportunities: 5, examples: [{ sentence: "I call him yesterday.", corrected: "I called him yesterday." }] } });
  });

  it("refuses a session that is too short, unjudged or with a broken exercise", () => {
    const five = body([right, right, right, right, right]);
    const bad = [
      { ...five, answers: five.answers.slice(1) },
      { ...five, code: "GR99" },
      { ...five, rung: "say" },
      { ...five, id: "x" },
      body([right, right, right, right, ["Yesterday I called him.", null]]),
      { ...five, answers: five.answers.map((a) => ({ ...a, exercise: { ...a.exercise, answer: a.exercise.prompt } })) },
    ];
    for (const b of bad) expect(() => parseGrammarPractice(b, catalogue)).toThrow(InvalidSubmission);
  });
});
