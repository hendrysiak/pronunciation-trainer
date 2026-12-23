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
  readGrammarQuestions,
  recordGrammarSession,
  rungPatterns,
  scoreGrammarSession,
  scoreGrammarUse,
  selectGrammarTargets,
  withGrammarDay,
  emptyGrammar,
  type GrammarExercise,
  type GrammarPracticeSubmission,
  type GrammarRecord,
  type GrammarSession,
  type LearnerGrammarTargets,
} from "../src/index";
import grammarJson from "../../content/grammar-catalogue.v1.json" with { type: "json" };

const catalogue = loadGrammarCatalogue(grammarJson);
const item = (code: string) => catalogue.items.find((i) => i.code === code)!;
const NOW = new Date("2026-12-23T09:00:00.000Z");
const WHY = "„Yesterday” to zakończony czas, więc potrzebny jest past simple.";
const RUNGS = ["recognise", "correct", "say"] as const;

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

  it("climbs all four rungs, then consolidates, so the next error gets its place, and is not picked again", () => {
    let targets = pick({ GR1: 5, GR2: 4 });
    for (const rung of RUNGS) targets = practise(targets, "GR1", rung, true, true);
    expect(active(targets)).toEqual(["GR1 use", "GR2 recognise"]);
    targets = practise(targets, "GR1", "use", true, false, true);
    expect(active(targets)).toEqual(["GR1 use", "GR2 recognise"]);
    const last = session("use", true);
    const done = recordGrammarSession(targets, "GR1", last);
    expect(done.promotion).toEqual({ code: "GR1", from: "use", to: "consolidating" });
    expect(done.targets.consolidating).toEqual([{ code: "GR1", since: last.at, lastSession: last.id, passed: 0 }]);
    expect(active(pick({ GR1: 5, GR2: 4, GR7: 3 }, done.targets))).toEqual(["GR2 recognise", "GR7 recognise"]);
  });

  it("goes on with the Targets that waited for the spoken rungs, before new ones", () => {
    const say = { code: "GR1", rung: "say", since: NOW.toISOString(), sessions: [session("correct", true)] } as const;
    // As stored before there were spoken rungs and Target Checks.
    const { demoted: _d, consolidating: _c, mastered: _m, checks: _k, ...old } = pick({ GR2: 4, GR7: 3 });
    const stored = parseGrammarTargets({ ...old, waiting: [say] })!;
    expect(stored).toMatchObject({ demoted: [], consolidating: [], mastered: [], checks: [] });
    // No free place yet.
    expect(pick({ GR1: 5 }, stored)).toBe(stored);
    expect(grammarTargetViews(catalogue, stored).map((v) => [v.code, v.waiting])).toEqual([["GR2", false], ["GR7", false], ["GR1", true]]);
    const free = pick({ GR1: 5, GR16: 5 }, { ...stored, active: stored.active.slice(0, 1) });
    expect(active(free)).toEqual(["GR2 recognise", "GR1 say"]);
    expect(free.waiting).toEqual([]);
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
    expect(parseGrammarTargets({ ...targets, consolidating: [{ code: "GR2" }] })).toBeNull();
    expect(parseGrammarTargets(null)).toBeNull();
  });
});

const choice = { pattern: "tense-choice", prompt: "She ___ the ticket yesterday.", cue: "", options: ["has closed", "closed"], answer: "closed", accept: [], why: WHY };
const gap = { pattern: "tense-gap", prompt: "We ___ (deploy) it yesterday.", cue: "", options: [], answer: "deployed", accept: [], why: WHY };
const correct = { pattern: "tense-correct", prompt: "I have called him yesterday.", cue: "", options: [], answer: "I called him yesterday.", accept: [], why: WHY };
const cued = { pattern: "duration-transform", prompt: "I bought this car two years ago.", cue: "for", options: [], answer: "I've had this car for two years.", accept: ["I have had this car for two years."], why: WHY };

describe("generated exercises", () => {
  it("has patterns for every rung with exercises, of every item, and accepts their samples", () => {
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

describe("questions for free speech", () => {
  const ask = (prompt: string, pattern = "tense-prompt") => ({ pattern, prompt });
  it("keeps those made from the item's pattern, once each", () => {
    const items = [ask("What have you built this year?"), ask("what have you built this year"), ask("What ___ you built?"), ask("Correct this.", "tense-correct"), ask(" "), null];
    const read = readGrammarQuestions(item("GR1"), { items });
    expect(read).toEqual([{ pattern: "tense-prompt", instruction: "Answer in 3–4 sentences.", prompt: "What have you built this year?" }]);
    expect(readGrammarQuestions(item("GR1"), { items }, read)).toEqual([]);
    expect(readGrammarQuestions(item("GR1"), null)).toEqual([]);
  });

  it("scores free speech by the places for the trained form, and not at all with fewer than 3", () => {
    const score = (errors: number, opportunities: number, code = "GR1") => {
      const analysis = { id: "session-0001", source: "practice", items: { [code]: { errors, opportunities, examples: [] } } } as unknown as GrammarRecord;
      return scoreGrammarUse({ id: "session-0001", code: "GR1", rung: "use" }, analysis, NOW);
    };
    expect(score(1, 5)).toEqual({ id: "session-0001", at: NOW.toISOString(), rung: "use", correct: 4, total: 5, passed: true });
    expect(score(1, 4)).toMatchObject({ correct: 3, passed: false });
    expect(score(0, 3)).toMatchObject({ passed: true });
    expect(score(0, 2)).toBeNull();
    expect(score(0, 9, "GR2")).toBeNull();
  });
});

describe("scoring", () => {
  const parse = (body: unknown) => parseGrammarPractice(body, catalogue) as GrammarPracticeSubmission;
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
    const passed = parse(body([right, right, right, ["Yesterday I called him.", true], ["I call him yesterday.", false]]));
    expect(scoreGrammarSession(passed, NOW)).toEqual({ id: "session-0001", at: NOW.toISOString(), rung: "correct", correct: 4, total: 5, passed: true });
    const failed = parse(body([right, right, right, right, ["", null], ["", null]]));
    expect(scoreGrammarSession(failed, NOW)).toMatchObject({ correct: 4, total: 6, passed: false });
  });

  it("does not let a verdict overrule the exercise", () => {
    const all = parse(body([right, right, right, ["I called him yesterday.", false], ["", true]]));
    expect(scoreGrammarSession(all, NOW).correct).toBe(4);
  });

  it("counts written errors for the Grammar Profile", () => {
    const all = parse(body([right, right, right, ["I call him yesterday.", false], ["", null]]));
    expect(grammarSessionCounts(all)).toEqual({ GR1: { errors: 2, opportunities: 5, examples: [{ sentence: "I call him yesterday.", corrected: "I called him yesterday." }] } });
  });

  it("takes spoken sentences like written ones, and free speech without answers", () => {
    const spoken = parse({ ...body([right, right, right, right, right]), rung: "say" });
    expect(scoreGrammarSession(spoken, NOW)).toMatchObject({ rung: "say", correct: 5, passed: true });
    expect(parse({ id: "session-0001", code: "GR1", rung: "use" })).toEqual({ id: "session-0001", code: "GR1", rung: "use" });
  });

  it("refuses a session that is too short, unjudged or with a broken exercise", () => {
    const five = body([right, right, right, right, right]);
    const bad = [
      { ...five, answers: five.answers.slice(1) },
      { ...five, code: "GR99" },
      { ...five, rung: "sing" },
      { ...five, rung: "use" },
      { ...five, id: "x" },
      body([right, right, right, right, ["Yesterday I called him.", null]]),
      { ...five, answers: five.answers.map((a) => ({ ...a, exercise: { ...a.exercise, answer: a.exercise.prompt } })) },
    ];
    for (const b of bad) expect(() => parseGrammarPractice(b, catalogue)).toThrow(InvalidSubmission);
  });
});
