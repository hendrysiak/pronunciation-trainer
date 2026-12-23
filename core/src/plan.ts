// The daily plan behind 'Start': which exercises fit the time the Learner has.
// It only decides; the exercises themselves are the same ones the Learner can
// pick by hand, so they count towards the same Targets and Error Profile.
import type { Scenario } from "./content/scenarios";
import { ROUND_CARDS } from "./round";
import type { OwnScenario, ScenarioLibraryView } from "./scenario-library";
import { MAX_SESSION_CHECKS, type DueCheck } from "./target-checks";
import type { ActiveTarget, TargetView } from "./targets";

/** The times 'Start' offers, in minutes; the first one is the "I have 5 min" shortcut. */
export const PLAN_MINUTES = [5, 10, 15, 20] as const;
export const DEFAULT_PLAN_MINUTES = 15;

/** A quick round card, scored, with its share of returning cards: about 15 s. */
const CARDS_PER_MINUTE = 4;
/** One Targeted Practice session, on any rung. */
export const TARGET_MINUTES = 4;
/** One Target Check: three cards. */
export const CHECK_MINUTES = 1;
/** A conversation shorter than this hardly starts; one longer than this crowds out the rest of the day. */
export const TALK_MINUTES = { min: 4, max: 10 } as const;

export type PlanStep =
  /** A quick round: Word List words and cards of the Targets that have no step of their own. */
  | { kind: "warm-up"; minutes: number; cards: number; targets: string[] }
  /** A Target Check of a Consolidating or Mastered Target. */
  | { kind: "check"; minutes: number; check: DueCheck }
  /** One Targeted Practice session of an active Target, on whatever rung it is by then. */
  | { kind: "target"; minutes: number; code: string }
  | { kind: "conversation"; minutes: number };

/**
 * The steps for the time available, in order: a warm-up, Target Checks, the
 * active Targets (the one practised longest ago first), a conversation. When
 * time is short a Target comes before the conversation, and the conversation
 * before a second Target. Due checks (the most overdue first, at most
 * MAX_SESSION_CHECKS) take spare time, then time from the warm-up, never from a
 * Target; one that does not fit stays due for the next session. The steps
 * never add up to more than `minutes`. Pure.
 */
export function buildPlan(input: {
  targets: readonly Pick<ActiveTarget, "code" | "sessions">[];
  /** As `dueChecks` gives them. */
  checks?: readonly DueCheck[];
  minutes: number;
}): PlanStep[] {
  const { targets, checks = [], minutes } = input;
  const waiting = [...targets].sort((a, b) => lastPractised(a).localeCompare(lastPractised(b)));
  let warmUp = minutes < 10 ? 1 : minutes < 20 ? 2 : 3;
  let left = minutes - warmUp;
  const chosen: string[] = [];
  const takeTarget = () => {
    if (waiting.length === 0 || left < TARGET_MINUTES) return false;
    chosen.push(waiting.shift()!.code);
    left -= TARGET_MINUTES;
    return true;
  };

  takeTarget();
  const talks = left >= TALK_MINUTES.min;
  if (talks) left -= TALK_MINUTES.min;
  while (takeTarget());

  const dueNow: DueCheck[] = [];
  for (const check of checks.slice(0, MAX_SESSION_CHECKS)) {
    // Only the shortest session goes without a warm-up.
    if (left >= CHECK_MINUTES) left -= CHECK_MINUTES;
    else if (warmUp - CHECK_MINUTES >= (minutes < 10 ? 0 : 1)) warmUp -= CHECK_MINUTES;
    else break;
    dueNow.push(check);
  }
  const talk = talks ? Math.min(TALK_MINUTES.max, TALK_MINUTES.min + left) : 0;
  // With nothing else to fit, the round has all the time.
  const round = chosen.length === 0 && !talks ? warmUp + left : warmUp;
  const cards = Math.max(1, Math.min(ROUND_CARDS, Math.floor(round * CARDS_PER_MINUTE)));

  return [
    ...(round > 0 ? [{ kind: "warm-up", minutes: round, cards, targets: waiting.map((t) => t.code) } as const] : []),
    ...dueNow.map((check): PlanStep => ({ kind: "check", minutes: CHECK_MINUTES, check })),
    ...chosen.map((code): PlanStep => ({ kind: "target", minutes: TARGET_MINUTES, code })),
    ...(talks ? [{ kind: "conversation", minutes: talk } as const] : []),
  ];
}

/** ISO 8601, so it sorts as text; empty for a Target never practised, which goes first. */
function lastPractised({ sessions }: Pick<ActiveTarget, "sessions">): string {
  return sessions.at(-1)?.at ?? "";
}

export interface TargetProgress {
  /** As it stands now; as it was before for a Target that left the active ones. */
  target: TargetView;
  /** What the plan changed; "started" is a Target that took a free place, "returned" one that failed its check. */
  change: "none" | "practised" | "moved-up" | "finished" | "started" | "returned";
}

/** What a plan did to the active Targets, for its end screen: those from before in their order, then new ones. Pure. */
export function planProgress(before: readonly TargetView[], after: readonly TargetView[]): TargetProgress[] {
  const known = before.map((old): TargetProgress => {
    const now = after.find((t) => t.code === old.code);
    // The only way out of the active Targets is off the top of the ladder.
    if (!now) return { target: old, change: "finished" };
    if (now.rungNumber > old.rungNumber) return { target: now, change: "moved-up" };
    return { target: now, change: now.sessionCount > old.sessionCount || now.roundCards !== old.roundCards ? "practised" : "none" };
  });
  const started = after.filter((t) => !before.some((old) => old.code === t.code));
  return [...known, ...started.map((target): TargetProgress => ({ target, change: target.demoted ? "returned" : "started" }))];
}

/**
 * Scenarios for the plan's conversation, best first: the Learner's own ones not
 * tried yet, then all the others by how rarely they were talked through, in
 * random order within a tie. Without a library (it did not load) only the
 * built-in ones. Pure.
 */
export function scenarioQueue(
  builtIn: readonly Scenario[],
  library: Pick<ScenarioLibraryView, "scenarios" | "talkCounts"> | null,
  /** From 0 up to 1, like Math.random. */
  random: () => number,
): (Scenario | OwnScenario)[] {
  const own = library?.scenarios ?? [];
  const isOwn = new Set(own.map((s) => s.id));
  const rank = ({ id }: { id: string }) => {
    const talks = library?.talkCounts[id] ?? 0;
    return talks === 0 && isOwn.has(id) ? -1 : talks;
  };
  return [...own, ...builtIn]
    .map((scenario) => ({ scenario, rank: rank(scenario), order: random() }))
    .sort((a, b) => a.rank - b.rank || a.order - b.order)
    .map(({ scenario }) => scenario);
}
