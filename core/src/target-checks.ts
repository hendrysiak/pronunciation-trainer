// Target Checks: whether a Target that left the active ones still holds. A
// Consolidating Target is checked at growing intervals until it is mastered;
// one Mastered Target is checked every week. After a break, a Return Check does
// the same for the active Targets. Due dates are worked out from the stored
// Targets each time, so there is no schedule to keep in step.
import type { Catalogue, Measure } from "./content/catalogue";
import { catalogueItem } from "./content/catalogue";
import type { ExerciseSets } from "./content/exercise-sets";
import type { Lexicon } from "./content/lexicon";
import { MIN_OPPORTUNITIES, PROFILE_WINDOW_DAYS, type ItemCounts } from "./error-profile";
import { pairsOf } from "./pair-check";
import {
  codeOf,
  evidenceOf,
  fields,
  idOf,
  itemCounts,
  practiceAttempts,
  practiceCards,
  sessionCards,
  supports,
  targetScore,
  type PracticeCard,
  type PracticeSubmission,
} from "./practice";
import { dayOf, type LearnerState } from "./records";
import { EXERCISE_LADDER, MAX_KEPT_CHECKS, type ConsolidatingTarget, type ParkedLists, type ParkedTarget, type Rung, type TargetCheck, type Targets } from "./targets";
import { addDays, chanceNoise } from "./trend";

/** Weeks from one check of a Consolidating Target to the next; passing the last one makes it mastered. */
export const CHECK_WEEKS = [1, 2, 4, 8] as const;
/** One Mastered Target is checked this often, and none of them more often than this. */
export const MASTERED_CHECK_DAYS = 7;
/** 'Start' holds at most this many checks a day; the others wait for the next day. */
export const MAX_SESSION_CHECKS = 2;
/** What one check asks for. */
export const CHECK_CARDS = { pairs: 2, sentences: 1 } as const;
/** After more days off than this, the active Targets are checked first. */
export const BREAK_DAYS = 7;
/** Cards of a Return Check, on the Target's own rung; free response has one topic. */
export const RETURN_CARDS = 3;

/** A check that can be done now. */
export interface DueCheck {
  code: string;
  title: string;
  measure: Measure;
  /** `active`: a Return Check. */
  status: TargetCheck["from"];
  /** Set for an active Target: the rung it is checked on. */
  rung?: Rung;
  /** UTC day it is due since; today for one brought forward. */
  dueOn: string;
  /** True when it comes before its date, because the error is back in natural speech. */
  early: boolean;
  /** Checks of this Target so far; the next one's cards start from it. */
  checksDone: number;
}

type CheckedState = Pick<LearnerState, "targets" | "days">;

/** The UTC day of the next scheduled check of a Consolidating Target. */
export function nextCheckOn(target: ConsolidatingTarget): string {
  const weeks = CHECK_WEEKS[Math.min(target.passed, CHECK_WEEKS.length - 1)]!;
  return addDays(dayOf(target.checkedAt ?? target.since), weeks * 7);
}

/**
 * Whether the error of a Consolidating Target is back: its rate in natural
 * speech since the Target was last checked (or began consolidating) is above
 * the rate of the 4 weeks before that, by more than chance. Practice does not
 * count, as in the Error Profile. Both sides need enough opportunities.
 */
export function errorIsRising(days: LearnerState["days"], target: ConsolidatingTarget, now: Date): boolean {
  return rateIsRising(days, (day) => day.items[target.code], target, now, MIN_OPPORTUNITIES);
}

/** The same for any counts by UTC day; `minOpportunities` is what each side needs. */
export function rateIsRising<Day>(
  days: Readonly<Record<string, Day>>,
  countsOf: (day: Day) => ItemCounts | undefined,
  target: ConsolidatingTarget,
  now: Date,
  minOpportunities: number,
): boolean {
  const last = dayOf(target.checkedAt ?? target.since);
  const today = dayOf(now);
  const count = (after: string, to: string): ItemCounts => {
    const sum = { errors: 0, opportunities: 0 };
    for (const day in days) {
      if (day <= after || day > to) continue;
      const found = countsOf(days[day]!);
      sum.errors += found?.errors ?? 0;
      sum.opportunities += found?.opportunities ?? 0;
    }
    return sum;
  };
  // A slow slide is seen too: only the latest 4 weeks count as "now".
  const windowStart = addDays(today, -PROFILE_WINDOW_DAYS);
  const later = count(windowStart > last ? windowStart : last, today);
  if (later.opportunities < minOpportunities) return false;
  const before = count(addDays(last, -PROFILE_WINDOW_DAYS), last);
  if (before.opportunities < minOpportunities) return false;
  return later.errors / later.opportunities - before.errors / before.opportunities > chanceNoise(before, later);
}

/**
 * True on the first day of practice after more than BREAK_DAYS off. Days are
 * those with a stored recording; today's own do not end it, so a round before
 * 'Start' does not hide it.
 */
export function isBackFromBreak(days: LearnerState["days"], now: Date): boolean {
  const today = dayOf(now);
  let last = "";
  for (const day in days) if (day < today && day > last) last = day;
  // Practice on day 1 and again on day 9 is 7 days off, on day 10 it is 8.
  return last !== "" && addDays(last, BREAK_DAYS + 1) < today;
}

/** A due check of a Target outside the active ones, before it is shown. */
export type DueParked = Pick<DueCheck, "code" | "dueOn" | "early"> & { status: "consolidating" | "mastered" };

/**
 * The checks due among the Targets outside the active ones, the most overdue
 * first: Consolidating Targets on or after their date, or earlier when their
 * error is rising, and once a week the Mastered Target checked longest ago.
 */
export function dueParked(
  { consolidating, mastered, checks }: Pick<ParkedLists, "consolidating" | "mastered" | "checks">,
  isRising: (target: ConsolidatingTarget) => boolean,
  now: Date,
): DueParked[] {
  const today = dayOf(now);
  const list = consolidating.flatMap((t): DueParked[] => {
    const dueOn = nextCheckOn(t);
    if (dueOn <= today) return [{ code: t.code, status: "consolidating", dueOn, early: false }];
    return isRising(t) ? [{ code: t.code, status: "consolidating", dueOn: today, early: true }] : [];
  });
  const oldest = [...mastered].sort((a, b) => a.checkedAt.localeCompare(b.checkedAt))[0];
  if (oldest) {
    // Counted from any mastered check, also of a Target that failed it and is no longer mastered.
    const last = checks.filter((c) => c.from === "mastered").at(-1)?.at ?? "";
    const dueOn = addDays(dayOf(last > oldest.checkedAt ? last : oldest.checkedAt), MASTERED_CHECK_DAYS);
    if (dueOn <= today) list.push({ code: oldest.code, status: "mastered", dueOn, early: false });
  }
  return list.sort((a, b) => a.dueOn.localeCompare(b.dueOn));
}

/**
 * Every Target Check due at `now`. After a break the active Targets come first,
 * each until it is checked or practised that day; then those of `dueParked`.
 */
export function dueChecks(state: CheckedState, catalogue: Catalogue, now: Date): DueCheck[] {
  const { active, checks } = state.targets;
  const today = dayOf(now);
  const due = (code: string, status: DueCheck["status"], dueOn: string, early = false): DueCheck => {
    const { title, measure } = catalogueItem(catalogue, code);
    return { code, title, measure, status, dueOn, early, checksDone: checks.filter((c) => c.code === code).length };
  };

  const list = dueParked(state.targets, (t) => errorIsRising(state.days, t, now), now).map((d) => due(d.code, d.status, d.dueOn, d.early));
  if (!isBackFromBreak(state.days, now)) return list;
  const isToday = (at: string | undefined) => at !== undefined && dayOf(at) === today;
  const back = active.filter(
    (t) => t.practised > 0 && !isToday(t.sessions.at(-1)?.at) && !checks.some((c) => c.code === t.code && isToday(c.at)),
  );
  return [...back.map((t) => ({ ...due(t.code, "active", today), rung: t.rung })), ...list];
}

/** The due checks 'Start' may still give today: every Return Check, and at most MAX_SESSION_CHECKS others a day. */
export function checksForStart(due: readonly DueCheck[], targets: Targets, now: Date): DueCheck[] {
  const today = dayOf(now);
  const done = targets.checks.filter((c) => c.from !== "active" && dayOf(c.at) === today).length;
  const isReturn = (d: DueCheck) => d.status === "active";
  return [...due.filter(isReturn), ...due.filter((d) => !isReturn(d)).slice(0, Math.max(0, MAX_SESSION_CHECKS - done))];
}

/**
 * The cards of a check, other ones each time: two minimal pairs (examples, for
 * an item without pairs) and a sentence. A Return Check has cards of the
 * Target's rung; on free response it has none but a topic (`checkPrompt`).
 */
export function checkCards(catalogue: Catalogue, sets: ExerciseSets, { code, rung, checksDone }: Pick<DueCheck, "code" | "rung" | "checksDone">): PracticeCard[] {
  if (rung) return sessionCards(practiceCards(catalogue, sets, code, rung), checksDone, RETURN_CARDS);
  return [
    ...sessionCards(practiceCards(catalogue, sets, code, "minimal-pairs"), checksDone, CHECK_CARDS.pairs),
    ...sessionCards(practiceCards(catalogue, sets, code, "reading-aloud"), checksDone, CHECK_CARDS.sentences),
  ];
}

/** The topic of a Return Check on the free-response rung; null for any other check. */
export function checkPrompt(sets: ExerciseSets, { code, rung, checksDone }: Pick<DueCheck, "code" | "rung" | "checksDone">) {
  return rung === "free-response" ? (sessionCards(sets.items[code]?.prompts ?? [], checksDone, 1)[0] ?? null) : null;
}

/** The body of `POST /practice/checks`: one finished Target Check. */
export interface CheckSubmission extends Omit<PracticeSubmission, "sessionId"> {
  /** Chosen by the app; a resent check is counted and stored once. */
  checkId: string;
}

/** Reads `POST /practice/checks`; every Attempt must be a Target Check. Throws InvalidSubmission. */
export function parseCheckSubmission(body: unknown, catalogue: Catalogue): CheckSubmission {
  const o = fields(body, ["checkId", "code", "attempts", "selfAssessment", "claudeAgrees"]);
  return { checkId: idOf(o, "checkId"), code: codeOf(o, catalogue), attempts: practiceAttempts(o, "target-check"), ...evidenceOf(o) };
}

/**
 * A check's result, by the same rules as a Targeted Practice session. Null when
 * it says nothing: none of the item's sounds were heard, or an indicative
 * item's evidence is missing with nothing against it (e.g. Claude did not
 * answer). A Target must not move back because of that; its check stays due.
 */
export function scoreCheck(
  catalogue: Catalogue,
  submission: CheckSubmission,
  options: { sets: ExerciseSets; threshold: number; lexicon?: Lexicon | undefined },
): Pick<TargetCheck, "score" | "passed"> | null {
  const { code, attempts, selfAssessment, claudeAgrees } = submission;
  const { sets, threshold, lexicon } = options;
  const item = catalogueItem(catalogue, code);
  const score = targetScore(item, attempts.map((s) => s.attempt), lexicon, pairsOf(item, sets));
  if (item.measure === "hard") return score === null ? null : { score, passed: score >= threshold };
  const counts = itemCounts(catalogue, sets, code, attempts, lexicon);
  const evidence = [
    selfAssessment === null ? null : selfAssessment === "good",
    claudeAgrees,
    counts.opportunities === 0 ? null : supports(counts, threshold),
  ];
  if (evidence.includes(false)) return { score, passed: false };
  return evidence.includes(null) ? null : { score, passed: true };
}

type CheckResult = Pick<TargetCheck, "id" | "score" | "passed">;

/** The lists after a check: what it changed, and the check itself at the end of `checks`. */
function withCheck<T extends ParkedLists>(targets: T, change: Partial<ParkedLists>, check: TargetCheck): { targets: T; check: TargetCheck } {
  return { targets: { ...targets, ...change, checks: [...targets.checks, check].slice(-MAX_KEPT_CHECKS) }, check };
}

/**
 * Moves a checked Target. An active one (Return Check) that fails goes back one
 * rung; a pass changes nothing, because three cards are not a session. The
 * others move as in `recordParkedCheck`. Pure; the caller fills free active places.
 */
export function recordTargetCheck(
  targets: Targets,
  due: Pick<DueCheck, "code" | "early">,
  result: CheckResult,
  now: Date,
): { targets: Targets; check: TargetCheck } {
  const active = targets.active.find((t) => t.code === due.code);
  if (!active) return recordParkedCheck(targets, due, result, now);
  const { id, score, passed } = result;
  const moved = withCheck(targets, {}, { id, code: due.code, at: now.toISOString(), score, passed, from: "active", to: "active" });
  const rung = EXERCISE_LADDER[EXERCISE_LADDER.indexOf(active.rung) - 1];
  if (passed || !rung) return moved;
  // Cards of the rung it left say nothing about this one, and the sessions that once passed it must not count again.
  const { open: _, ...rest } = active;
  const sessions = active.sessions.filter((s) => s.rung !== rung);
  return { ...moved, targets: { ...moved.targets, active: targets.active.map((t) => (t === active ? { ...rest, rung, sessions } : t)) } };
}

/**
 * Moves a checked Target that is not active. Consolidating: a pass goes on to
 * the next interval, and after the last one the Target is mastered; a fail
 * sends it back towards the active ones, ahead of new Targets. An early check
 * that passes only starts its interval again, so mastery still takes a full 8
 * weeks. Mastered: a fail makes it consolidating from the first interval, so
 * failing that check too (two in a row) makes it active. Pure.
 */
export function recordParkedCheck<T extends ParkedLists>(
  targets: T,
  { code, early }: Pick<DueCheck, "code" | "early">,
  { id, score, passed: held }: CheckResult,
  now: Date,
): { targets: T; check: TargetCheck } {
  const at = now.toISOString();
  const without = <P extends ParkedTarget>(list: readonly P[]) => list.filter((t) => t.code !== code);
  const moved = (change: Partial<ParkedLists>, from: TargetCheck["from"], to: TargetCheck["to"]) =>
    withCheck(targets, change, { id, code, at, score, passed: held, from, to });

  const mastered = targets.mastered.find((t) => t.code === code);
  if (mastered) {
    if (held) {
      return moved({ mastered: targets.mastered.map((t) => (t === mastered ? { ...t, checkedAt: at } : t)) }, "mastered", "mastered");
    }
    const back: ConsolidatingTarget = { code, since: at, passed: 0 };
    return moved({ mastered: without(targets.mastered), consolidating: [...targets.consolidating, back] }, "mastered", "consolidating");
  }

  const target = targets.consolidating.find((t) => t.code === code);
  if (!target) throw new Error(`${code} is not a Target`);
  if (!held) {
    return moved(
      { consolidating: without(targets.consolidating), demoted: [...targets.demoted, { code, since: at }] },
      "consolidating",
      "active",
    );
  }
  const passed = early ? target.passed : target.passed + 1;
  if (passed >= CHECK_WEEKS.length) {
    return moved(
      { consolidating: without(targets.consolidating), mastered: [...targets.mastered, { code, since: at, checkedAt: at }] },
      "consolidating",
      "mastered",
    );
  }
  return moved(
    { consolidating: targets.consolidating.map((t) => (t === target ? { ...t, passed, checkedAt: at } : t)) },
    "consolidating",
    "consolidating",
  );
}

/** A Target outside the active ones, as the Targets screen shows it. */
export interface ParkedView {
  code: string;
  title: string;
  measure: Measure;
}

export interface ParkedTargets {
  /** Failed a check and waiting for a free active place. */
  waiting: ParkedView[];
  /** The one checked soonest first. */
  consolidating: (ParkedView & { checksPassed: number; checkCount: number; nextCheckOn: string })[];
  /** The one checked longest ago first. */
  mastered: (ParkedView & { checkedOn: string })[];
  /** Checks that can be done now, the most overdue first. */
  due: DueCheck[];
  /** Those of them for 'Start' today. */
  forStart: DueCheck[];
}

export function parkedTargets(state: CheckedState, catalogue: Catalogue, now: Date): ParkedTargets {
  const { demoted, consolidating, mastered } = state.targets;
  const due = dueChecks(state, catalogue, now);
  const view = ({ code }: ParkedTarget): ParkedView => {
    const { title, measure } = catalogueItem(catalogue, code);
    return { code, title, measure };
  };
  return {
    waiting: demoted.map(view),
    consolidating: consolidating
      .map((t) => ({
        ...view(t),
        checksPassed: t.passed,
        checkCount: CHECK_WEEKS.length,
        nextCheckOn: due.find((d) => d.code === t.code)?.dueOn ?? nextCheckOn(t),
      }))
      .sort((a, b) => a.nextCheckOn.localeCompare(b.nextCheckOn)),
    mastered: mastered
      .map((t) => ({ ...view(t), checkedOn: dayOf(t.checkedAt) }))
      .sort((a, b) => a.checkedOn.localeCompare(b.checkedOn)),
    due,
    forStart: checksForStart(due, state.targets, now),
  };
}
