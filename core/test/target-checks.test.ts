import { describe, expect, it } from "vitest";
import {
  buildPlan,
  CHECK_WEEKS,
  checkCards,
  checkPrompt,
  checksForStart,
  defaultSettings,
  isBackFromBreak,
  targetViews,
  type Rung,
  DEMOTED_RUNG,
  dueChecks,
  emptyState,
  InvalidSubmission,
  loadCatalogue,
  loadExerciseSets,
  noTargets,
  parkedTargets,
  parseCheckSubmission,
  parseTargets,
  recordTargetCheck,
  scoreCheck,
  selectTargets,
  type ActiveTarget,
  type Attempt,
  type CheckSubmission,
  type DueCheck,
  type LearnerState,
  type Targets,
} from "../src/index";
import catalogueJson from "../../content/error-catalogue.v1.json" with { type: "json" };
import setsJson from "../../content/exercise-sets.v1.json" with { type: "json" };

const catalogue = loadCatalogue(catalogueJson);
const sets = loadExerciseSets(setsJson, catalogue);

/** Day 0 is 1 June 2027. */
const onDay = (n: number, time = "10:00") => new Date(Date.parse(`2027-06-01T${time}:00Z`) + n * 86_400_000);
const iso = (n: number) => onDay(n).toISOString();
const dayKey = (n: number) => iso(n).slice(0, 10);

function stateWith(targets: Partial<Targets>, speech: Record<number, [errors: number, opportunities: number]> = {}, code = "G3"): LearnerState {
  const days: LearnerState["days"] = {};
  for (const [n, [errors, opportunities]] of Object.entries(speech)) {
    days[dayKey(Number(n))] = { attempts: 1, audioSeconds: 5, lastAt: iso(Number(n)), items: { [code]: { errors, opportunities, examples: [] } } };
  }
  return { ...emptyState("learner-1", catalogue), targets: { ...noTargets(), ...targets }, days };
}
const due = (state: LearnerState, n: number) => dueChecks(state, catalogue, onDay(n));
const codes = (list: DueCheck[]) => list.map((d) => d.code);

/** Does the due check of `code` on day `n`. */
function check(state: LearnerState, n: number, passed: boolean, code = "G3") {
  const found = due(state, n).find((d) => d.code === code);
  if (!found) throw new Error(`${code} is not due on day ${n}`);
  const { targets, check } = recordTargetCheck(state.targets, found, { id: `check-${n}-${code}`, score: passed ? 90 : 60, passed }, onDay(n));
  return { state: { ...state, targets }, check };
}

const fresh = () => stateWith({ consolidating: [{ code: "G3", since: iso(0), passed: 0 }] });

describe("the life of a Consolidating Target", () => {
  it("is checked 1, 2, 4 and 8 weeks apart, and the last pass makes it mastered", () => {
    let state = fresh();
    let day = 0;
    for (const [i, weeks] of CHECK_WEEKS.entries()) {
      expect(due(state, day + weeks * 7 - 1)).toEqual([]);
      day += weeks * 7;
      const done = check(state, day, true);
      expect(done.check).toMatchObject({ from: "consolidating", to: i === 3 ? "mastered" : "consolidating", passed: true });
      state = done.state;
    }
    expect(state.targets.consolidating).toEqual([]);
    expect(state.targets.mastered).toEqual([{ code: "G3", since: iso(105), checkedAt: iso(105) }]);
    expect(state.targets.checks).toHaveLength(4);
  });

  it("is due from the start of the day, whatever the hour it was checked", () => {
    const state = stateWith({ consolidating: [{ code: "G3", since: onDay(0, "23:00").toISOString(), passed: 0 }] });
    expect(codes(dueChecks(state, catalogue, onDay(7, "00:30")))).toEqual(["G3"]);
  });

  it("counts the next interval from the day it was done, when a check comes late", () => {
    const { state } = check(fresh(), 20, true);
    expect(due(state, 33)).toEqual([]);
    expect(codes(due(state, 34))).toEqual(["G3"]);
  });

  it("goes back to reading aloud after a failed check, ahead of new Targets", () => {
    const { state, check: result } = check(fresh(), 7, false);
    expect(result).toMatchObject({ to: "active", passed: false });
    expect(state.targets.consolidating).toEqual([]);
    const profile = { from: "", to: "", indicative: [], hard: [{ code: "G4", weight: 3, errors: 9 }] } as unknown as Parameters<typeof selectTargets>[1];
    const { active } = selectTargets(catalogue, profile, state.targets, onDay(7));
    expect(active.map((t) => [t.code, t.rung, t.demoted])).toEqual([["G3", DEMOTED_RUNG, true], ["G4", "minimal-pairs", false]]);
  });
});

describe("the check of a Mastered Target", () => {
  const mastered = (a: number, b: number) => stateWith({ mastered: [{ code: "G3", since: iso(0), checkedAt: iso(a) }, { code: "G4", since: iso(0), checkedAt: iso(b) }] });

  it("comes once a week, for the one checked longest ago", () => {
    let state = mastered(5, 2);
    expect(due(state, 8)).toEqual([]);
    expect(codes(due(state, 9))).toEqual(["G4"]);
    ({ state } = check(state, 9, true, "G4"));
    expect(state.targets.mastered.find((t) => t.code === "G4")!.checkedAt).toBe(iso(9));
    // G3 was checked over a week ago by then, but one was checked on day 9.
    expect(due(state, 15)).toEqual([]);
    expect(codes(due(state, 16))).toEqual(["G3"]);
  });

  it("sends it to consolidating after one fail, with a check in a week, and to active after two in a row", () => {
    const first = check(mastered(5, 2), 9, false, "G4");
    expect(first.check).toMatchObject({ from: "mastered", to: "consolidating" });
    expect(first.state.targets.mastered.map((t) => t.code)).toEqual(["G3"]);
    // The weekly check was used up by the Target that failed it.
    expect(due(first.state, 15)).toEqual([]);
    expect(codes(due(first.state, 16)).sort()).toEqual(["G3", "G4"]);
    const second = check(first.state, 16, false, "G4");
    expect(second.check.to).toBe("active");
    expect(second.state.targets.demoted.map((t) => t.code)).toEqual(["G4"]);
  });

  it("goes through the intervals again when it passes the check after a fail", () => {
    const { state } = check(check(mastered(5, 2), 9, false, "G4").state, 16, true, "G4");
    expect(state.targets.consolidating).toMatchObject([{ code: "G4", passed: 1 }]);
  });
});

describe("a check brought forward", () => {
  // Passed two checks, the last one on day 21; the next one is planned for day 49.
  const target = { consolidating: [{ code: "G3", since: iso(0), passed: 2, checkedAt: iso(21) }] };

  it("comes when the error rate in natural speech has risen by more than chance", () => {
    const state = stateWith(target, { 10: [2, 40], 24: [6, 15], 26: [6, 15] });
    expect(due(state, 26)).toMatchObject([{ code: "G3", early: true, dueOn: dayKey(26), status: "consolidating" }]);
  });

  it("does not come for a small rise, for too little speech, or with nothing to compare with", () => {
    expect(due(stateWith(target, { 10: [4, 40], 24: [4, 30] }), 26)).toEqual([]);
    expect(due(stateWith(target, { 10: [2, 40], 24: [5, 9] }), 26)).toEqual([]);
    expect(due(stateWith(target, { 24: [20, 30] }), 26)).toEqual([]);
  });

  it("does not come when the rate falls, or when another item's rises", () => {
    expect(due(stateWith(target, { 10: [30, 40], 24: [2, 30] }), 26)).toEqual([]);
    expect(due(stateWith(target, { 10: [2, 40], 24: [20, 30] }, "G4"), 26)).toEqual([]);
  });

  it("starts the interval again when passed, without counting as the scheduled check", () => {
    const { state } = check(stateWith(target, { 10: [2, 40], 24: [12, 30] }), 26, true);
    expect(state.targets.consolidating).toMatchObject([{ passed: 2, checkedAt: iso(26) }]);
    expect(due(state, 53)).toEqual([]);
    expect(due(state, 54)).toMatchObject([{ early: false }]);
  });

  it("moves the Target back when failed, like any check", () => {
    const { check: result } = check(stateWith(target, { 10: [2, 40], 24: [12, 30] }), 26, false);
    expect(result.to).toBe("active");
  });
});

describe("dueChecks in a session", () => {
  const three = stateWith({
    consolidating: [
      { code: "G3", since: iso(4), passed: 0 },
      { code: "G4", since: iso(0), passed: 0 },
      { code: "G5", since: iso(2), passed: 0 },
    ],
  });
  const active = (code: string): Pick<ActiveTarget, "code" | "sessions"> => ({ code, sessions: [] });
  const outline = (minutes: number, checks: DueCheck[], targets = ["G6", "G7"]) =>
    buildPlan({ targets: targets.map(active), checks, minutes }).map((s) => (s.kind === "check" ? `check ${s.check.code}` : s.kind === "target" ? s.code : `${s.kind} ${s.minutes}`));

  it("puts the most overdue first", () => {
    expect(codes(due(three, 12))).toEqual(["G4", "G5", "G3"]);
  });

  it("are at most 2 a day, and the rest wait for the next day", () => {
    const start = (state: LearnerState, n: number) => codes(checksForStart(due(state, n), state.targets, onDay(n)));
    expect(start(three, 12)).toEqual(["G4", "G5"]);
    let { state } = check(three, 12, true, "G4");
    expect(start(state, 12)).toEqual(["G5"]);
    ({ state } = check(state, 12, true, "G5"));
    expect(start(state, 12)).toEqual([]);
    expect(start(state, 13)).toEqual(["G3"]);
  });

  const forStart = checksForStart(due(three, 12), three.targets, onDay(12));

  it("take spare time, then time from the warm-up", () => {
    expect(outline(15, forStart)).toEqual(["warm-up 1", "check G4", "check G5", "G6", "G7", "conversation 4"]);
    expect(outline(20, forStart)).toEqual(["warm-up 3", "check G4", "check G5", "G6", "G7", "conversation 7"]);
  });

  it("keeps the Target in a short session, and a warm-up in all but the shortest", () => {
    expect(outline(5, forStart)).toEqual(["check G4", "G6"]);
    expect(outline(10, forStart)).toEqual(["warm-up 1", "check G4", "G6", "conversation 4"]);
  });

  it("never goes over the time", () => {
    for (let minutes = 1; minutes <= 60; minutes++) {
      for (let n = 0; n <= 3; n++) {
        const plan = buildPlan({ targets: ["G6", "G7", "G8"].slice(0, n).map(active), checks: forStart, minutes });
        expect(plan.reduce((sum, s) => sum + s.minutes, 0)).toBeLessThanOrEqual(minutes);
        expect(plan.every((s) => s.minutes > 0)).toBe(true);
      }
    }
  });
});

describe("Return Checks after a break", () => {
  const session = (id: string, day: number, rung: Rung, passed = true) => ({ id, at: iso(day), rung, score: 90, passed });
  const active = (code: string, rung: Rung, sessions: ActiveTarget["sessions"]): ActiveTarget => ({
    code, rung, since: iso(0), demoted: false, sessions, practised: sessions.length,
  });
  const targets: Partial<Targets> = {
    active: [
      active("G3", "shadowing", [session("a", 0, "reading-aloud"), session("b", 0, "reading-aloud"), session("c", 1, "shadowing")]),
      active("G4", "minimal-pairs", [session("d", 1, "minimal-pairs")]),
      active("G5", "minimal-pairs", []),
    ],
    consolidating: [{ code: "G6", since: iso(0), passed: 0 }],
  };
  /** Practised last on day 1. */
  const state = stateWith(targets, { 1: [0, 5] });
  const withPracticeOn = (n: number, s = state): LearnerState => ({ ...s, days: { ...s.days, [dayKey(n)]: s.days[dayKey(1)]! } });

  it("come after more than 7 days off, not after exactly 7", () => {
    // Days 2 to 8 are 7 days off; days 2 to 9 are 8.
    expect(codes(due(state, 9))).toEqual(["G6"]);
    expect(due(state, 10).map((d) => [d.code, d.status, d.rung])).toEqual([["G3", "active", "shadowing"], ["G4", "active", "minimal-pairs"], ["G6", "consolidating", undefined]]);
  });

  it("do not come before the first practice ever, or for a Target never practised", () => {
    expect(isBackFromBreak({}, onDay(10))).toBe(false);
    expect(codes(due(state, 10))).not.toContain("G5");
  });

  it("stay due after other practice that day, and are gone the day after", () => {
    expect(codes(due(withPracticeOn(10), 10))).toEqual(["G3", "G4", "G6"]);
    expect(codes(due(withPracticeOn(10), 11))).toEqual(["G6"]);
  });

  it("move a Target back one rung only when failed", () => {
    const passed = check(state, 10, true);
    expect(passed.state.targets.active).toEqual(state.targets.active);
    expect(codes(due(passed.state, 10))).toEqual(["G4", "G6"]);

    const failed = check(state, 10, false);
    expect(failed.check).toMatchObject({ from: "active", to: "active", passed: false });
    // The sessions that passed this rung before do not promote it again at once.
    expect(targetViews(catalogue, failed.state.targets, defaultSettings())[0]).toMatchObject({ code: "G3", rung: "reading-aloud", passedInARow: 0, sessionCount: 3 });
    expect(codes(due(failed.state, 10))).toEqual(["G4", "G6"]);
  });

  it("leave a Target on the first rung where it is", () => {
    expect(check(state, 10, false, "G4").state.targets.active[1]).toEqual(state.targets.active[1]);
  });

  it("start the session, do not use up the checks of the day, and keep within the time", () => {
    const { state: next } = check(state, 10, true);
    const checks = checksForStart(due(next, 10), next.targets, onDay(10));
    expect(codes(checks)).toEqual(["G4", "G6"]);
    const all = checksForStart(due(state, 10), state.targets, onDay(10));
    const outline = (minutes: number) => buildPlan({ targets: state.targets.active, checks: all, minutes }).map((s) => (s.kind === "check" ? s.check.code : s.kind));
    expect(outline(15)).toEqual(["G3", "G4", "warm-up", "G6", "target", "conversation"]);
    expect(outline(5).slice(0, 3)).toEqual(["G3", "G4", "warm-up"]);
    for (let minutes = 1; minutes <= 60; minutes++) {
      const plan = buildPlan({ targets: state.targets.active, checks: all, words: 20, minutes });
      expect(plan.reduce((sum, s) => sum + s.minutes, 0)).toBeLessThanOrEqual(minutes);
    }
  });

  it("ask for cards of the Target's rung, or a topic on free response", () => {
    expect(checkCards(catalogue, sets, { code: "G3", rung: "shadowing", checksDone: 0 }).map((c) => c.kind)).toEqual(["shadow", "shadow", "shadow"]);
    expect(checkPrompt(sets, { code: "G3", rung: "shadowing", checksDone: 0 })).toBeNull();
    const free = { code: "G3", rung: "free-response" as const, checksDone: 1 };
    expect(checkCards(catalogue, sets, free)).toEqual([]);
    expect(checkPrompt(sets, free)).toBe(sets.items.G3!.prompts[1]);
  });
});

describe("checkCards", () => {
  it("asks for two minimal pairs and a sentence, other ones the next time", () => {
    const first = checkCards(catalogue, sets, { code: "G3", checksDone: 0 });
    expect(first.map((c) => c.kind)).toEqual(["pair", "pair", "phrase"]);
    const second = checkCards(catalogue, sets, { code: "G3", checksDone: 1 });
    for (const card of second) expect(first).not.toContainEqual(card);
  });

  it("has three cards for every catalogue item", () => {
    for (const { code } of catalogue.items) expect(checkCards(catalogue, sets, { code, checksDone: 3 })).toHaveLength(3);
  });
});

/** "pin" with its first sound at `score`: a chance for G1 (indicative); "ship" for G3 (hard). */
function said(word: "pin" | "ship", score: number): Attempt {
  const phonemes = word === "pin" ? ["p", "ɪ", "n"] : ["ʃ", "ɪ", "p"];
  const trained = word === "pin" ? "p" : "ɪ";
  return {
    schemaVersion: 1,
    referenceText: word,
    recognizedText: word,
    scores: { pronunciation: 90, accuracy: 90, fluency: 90, completeness: 100, prosody: null },
    words: [{ word, accuracy: 90, errorType: "None", phonemes: phonemes.map((phoneme) => ({ phoneme, accuracy: phoneme === trained ? score : 95, alternatives: [] })) }],
  };
}

describe("scoreCheck", () => {
  const submission = (attempt: Attempt, code: string, evidence: Partial<CheckSubmission> = {}): CheckSubmission => ({
    checkId: "check-0001", code, attempts: [{ activity: "target-check", audioSeconds: 3, attempt }], selfAssessment: null, claudeAgrees: null, ...evidence,
  });
  const score = (s: CheckSubmission, threshold = 80) => scoreCheck(catalogue, s, { sets, threshold });

  it("passes a hard item at its threshold", () => {
    expect(score(submission(said("ship", 80), "G3"))).toEqual({ score: 80, passed: true });
    expect(score(submission(said("ship", 79), "G3"))).toEqual({ score: 79, passed: false });
    expect(score(submission(said("ship", 75), "G3"), 70)).toEqual({ score: 75, passed: true });
  });

  it("gives no result when the sound was not heard", () => {
    expect(score(submission({ ...said("ship", 80), words: [] }, "G3"))).toBeNull();
  });

  it("judges an indicative item by the three kinds of evidence", () => {
    const good = { selfAssessment: "good", claudeAgrees: true } as const;
    expect(score(submission(said("pin", 90), "G1", good))).toMatchObject({ passed: true });
    expect(score(submission(said("pin", 90), "G1", { ...good, selfAssessment: "ok" }))).toMatchObject({ passed: false });
    expect(score(submission(said("pin", 90), "G1", { ...good, claudeAgrees: false }))).toMatchObject({ passed: false });
  });

  it("does not hold a missing answer from Claude against the Target", () => {
    expect(score(submission(said("pin", 90), "G1", { selfAssessment: "good" }))).toBeNull();
    expect(score(submission(said("pin", 90), "G1", { selfAssessment: "poor" }))).toMatchObject({ passed: false });
  });
});

describe("parseCheckSubmission", () => {
  const body = { checkId: "check-0001", code: "G3", attempts: [{ activity: "target-check", audioSeconds: 3, attempt: said("ship", 80) }] };

  it("reads a check and refuses Attempts of another activity", () => {
    expect(parseCheckSubmission(body, catalogue)).toMatchObject({ checkId: "check-0001", selfAssessment: null });
    const wrong = { ...body, attempts: [{ ...body.attempts[0], activity: "targeted-practice" }] };
    expect(() => parseCheckSubmission(wrong, catalogue)).toThrow(InvalidSubmission);
  });
});

describe("stored Targets", () => {
  it("read back as they were", () => {
    const { state } = check(stateWith({ consolidating: [{ code: "G3", since: iso(0), passed: 0 }], mastered: [{ code: "G4", since: iso(0), checkedAt: iso(3) }] }), 7, true);
    expect(parseTargets(JSON.parse(JSON.stringify(state.targets)), catalogue)).toEqual(state.targets);
  });

  it("from before Target Checks count as not checked yet", () => {
    const old = { active: [], demoted: [], consolidating: [{ code: "G3", since: iso(0) }], mastered: [{ code: "G4", since: iso(1) }] };
    expect(parseTargets(old, catalogue)).toEqual({
      active: [],
      demoted: [],
      consolidating: [{ code: "G3", since: iso(0), passed: 0 }],
      mastered: [{ code: "G4", since: iso(1), checkedAt: iso(1) }],
      checks: [],
    });
  });
});

describe("parkedTargets", () => {
  it("shows every state outside the active ones, with the next and the last check", () => {
    const state = stateWith({
      demoted: [{ code: "G6", since: iso(0) }],
      consolidating: [{ code: "G3", since: iso(0), passed: 1, checkedAt: iso(7) }, { code: "G5", since: iso(1), passed: 0 }],
      mastered: [{ code: "G4", since: iso(0), checkedAt: iso(6) }],
    });
    const parked = parkedTargets(state, catalogue, onDay(10));
    expect(parked.waiting.map((t) => t.code)).toEqual(["G6"]);
    expect(parked.consolidating.map((t) => [t.code, t.checksPassed, t.nextCheckOn])).toEqual([["G5", 0, dayKey(8)], ["G3", 1, dayKey(21)]]);
    expect(parked.mastered).toMatchObject([{ code: "G4", checkedOn: dayKey(6) }]);
    expect(codes(parked.due)).toEqual(["G5"]);
  });
});
