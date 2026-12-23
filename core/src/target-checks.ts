// Target Checks: whether a Target that left the active ones still holds. A
// Consolidating Target is checked at growing intervals until it is mastered;
// one Mastered Target is checked every week. Due dates are worked out from the
// stored Targets each time, so there is no schedule to keep in step.
import type { Catalogue, Measure } from "./content/catalogue";
import { catalogueItem } from "./content/catalogue";
import type { ExerciseSets } from "./content/exercise-sets";
import type { Lexicon } from "./content/lexicon";
import { MIN_OPPORTUNITIES, PROFILE_WINDOW_DAYS, type ItemCounts } from "./error-profile";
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
import { MAX_KEPT_CHECKS, type ConsolidatingTarget, type ParkedTarget, type TargetCheck, type Targets } from "./targets";
import { addDays, chanceNoise } from "./trend";

/** Weeks from one check of a Consolidating Target to the next; passing the last one makes it mastered. */
export const CHECK_WEEKS = [1, 2, 4, 8] as const;
/** One Mastered Target is checked this often, and none of them more often than this. */
export const MASTERED_CHECK_DAYS = 7;
/** A session from 'Start' holds at most this many checks; the others wait for the next one. */
export const MAX_SESSION_CHECKS = 2;
/** What one check asks for. */
export const CHECK_CARDS = { pairs: 2, sentences: 1 } as const;

/** A check that can be done now. */
export interface DueCheck {
  code: string;
  title: string;
  measure: Measure;
  status: "consolidating" | "mastered";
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
  const last = dayOf(target.checkedAt ?? target.since);
  const today = dayOf(now);
  const count = (after: string, to: string): ItemCounts => {
    const sum = { errors: 0, opportunities: 0 };
    for (const day in days) {
      if (day <= after || day > to) continue;
      const found = days[day]!.items[target.code];
      sum.errors += found?.errors ?? 0;
      sum.opportunities += found?.opportunities ?? 0;
    }
    return sum;
  };
  // A slow slide is seen too: only the latest 4 weeks count as "now".
  const windowStart = addDays(today, -PROFILE_WINDOW_DAYS);
  const later = count(windowStart > last ? windowStart : last, today);
  if (later.opportunities < MIN_OPPORTUNITIES) return false;
  const before = count(addDays(last, -PROFILE_WINDOW_DAYS), last);
  if (before.opportunities < MIN_OPPORTUNITIES) return false;
  return later.errors / later.opportunities - before.errors / before.opportunities > chanceNoise(before, later);
}

/**
 * Every Target Check due at `now`, the most overdue first: Consolidating
 * Targets on or after their date, or earlier when their error is rising, and
 * once a week the Mastered Target checked longest ago.
 */
export function dueChecks(state: CheckedState, catalogue: Catalogue, now: Date): DueCheck[] {
  const { consolidating, mastered, checks } = state.targets;
  const today = dayOf(now);
  const due = (code: string, status: DueCheck["status"], dueOn: string, early = false): DueCheck => {
    const { title, measure } = catalogueItem(catalogue, code);
    return { code, title, measure, status, dueOn, early, checksDone: checks.filter((c) => c.code === code).length };
  };

  const list = consolidating.flatMap((t) => {
    const dueOn = nextCheckOn(t);
    if (dueOn <= today) return due(t.code, "consolidating", dueOn);
    return errorIsRising(state.days, t, now) ? due(t.code, "consolidating", today, true) : [];
  });
  const oldest = [...mastered].sort((a, b) => a.checkedAt.localeCompare(b.checkedAt))[0];
  if (oldest) {
    // Counted from any mastered check, also of a Target that failed it and is no longer mastered.
    const last = checks.filter((c) => c.from === "mastered").at(-1)?.at ?? "";
    const dueOn = addDays(dayOf(last > oldest.checkedAt ? last : oldest.checkedAt), MASTERED_CHECK_DAYS);
    if (dueOn <= today) list.push(due(oldest.code, "mastered", dueOn));
  }
  return list.sort((a, b) => a.dueOn.localeCompare(b.dueOn));
}

/** The cards of a check: two minimal pairs (examples, for an item without pairs) and a sentence, other ones each time. */
export function checkCards(catalogue: Catalogue, sets: ExerciseSets, code: string, checksDone: number): PracticeCard[] {
  return [
    ...sessionCards(practiceCards(catalogue, sets, code, "minimal-pairs"), checksDone, CHECK_CARDS.pairs),
    ...sessionCards(practiceCards(catalogue, sets, code, "reading-aloud"), checksDone, CHECK_CARDS.sentences),
  ];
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
  options: { threshold: number; lexicon?: Lexicon | undefined },
): Pick<TargetCheck, "score" | "passed"> | null {
  const { code, attempts, selfAssessment, claudeAgrees } = submission;
  const { threshold, lexicon } = options;
  const item = catalogueItem(catalogue, code);
  const score = targetScore(item, attempts.map((s) => s.attempt), lexicon);
  if (item.measure === "hard") return score === null ? null : { score, passed: score >= threshold };
  const counts = itemCounts(catalogue, code, attempts, lexicon);
  const evidence = [
    selfAssessment === null ? null : selfAssessment === "good",
    claudeAgrees,
    counts.opportunities === 0 ? null : supports(counts, threshold),
  ];
  if (evidence.includes(false)) return { score, passed: false };
  return evidence.includes(null) ? null : { score, passed: true };
}

/**
 * Moves a checked Target. Consolidating: a pass goes on to the next interval,
 * and after the last one the Target is mastered; a fail sends it back towards
 * the active ones, ahead of new Targets. An early check that passes only starts
 * its interval again, so mastery still takes a full 8 weeks. Mastered: a fail
 * makes it consolidating from the first interval, so failing that check too
 * (two in a row) makes it active. Pure; the caller fills free active places.
 */
export function recordTargetCheck(
  targets: Targets,
  due: Pick<DueCheck, "code" | "early">,
  result: Pick<TargetCheck, "id" | "score" | "passed">,
  now: Date,
): { targets: Targets; check: TargetCheck } {
  const { code, early } = due;
  const at = now.toISOString();
  const without = <T extends ParkedTarget>(list: readonly T[]) => list.filter((t) => t.code !== code);
  const moved = (change: Partial<Targets>, from: TargetCheck["from"], to: TargetCheck["to"]) => {
    const { id, score, passed } = result;
    const check: TargetCheck = { id, code, at, score, passed, from, to };
    return { targets: { ...targets, ...change, checks: [...targets.checks, check].slice(-MAX_KEPT_CHECKS) }, check };
  };

  const mastered = targets.mastered.find((t) => t.code === code);
  if (mastered) {
    if (result.passed) {
      return moved({ mastered: targets.mastered.map((t) => (t === mastered ? { ...t, checkedAt: at } : t)) }, "mastered", "mastered");
    }
    const back: ConsolidatingTarget = { code, since: at, passed: 0 };
    return moved({ mastered: without(targets.mastered), consolidating: [...targets.consolidating, back] }, "mastered", "consolidating");
  }

  const target = targets.consolidating.find((t) => t.code === code);
  if (!target) throw new Error(`${code} is not a Consolidating or Mastered Target`);
  if (!result.passed) {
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
  };
}
