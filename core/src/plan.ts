// The daily plan behind 'Start': which exercises fit the time the Learner has.
// It only decides; the exercises themselves are the same ones the Learner can
// pick by hand, so they count towards the same Targets and Error Profile.
import type { Scenario } from "./content/scenarios";
import type { GrammarStart } from "./grammar-checks";
import { ROUND_CARDS } from "./round";
import type { OwnScenario, ScenarioLibraryView } from "./scenario-library";
import type { ExtraOffer } from "./speaking";
import type { DueCheck } from "./target-checks";
import type { ActiveTarget, TargetView } from "./targets";
import { MAX_SESSION_WORDS } from "./word-reviews";

/** The times 'Start' offers, in minutes; the first one is the "I have 5 min" shortcut. */
export const PLAN_MINUTES = [5, 10, 15, 20] as const;
export const DEFAULT_PLAN_MINUTES = 15;

/** A quick round card, scored, with its share of returning cards: about 15 s. */
const CARDS_PER_MINUTE = 4;
/** One Targeted Practice session, on any rung. */
export const TARGET_MINUTES = 4;
/** One Target Check: three cards. */
export const CHECK_MINUTES = 1;
/** One grammar session or Target Check. */
export const GRAMMAR_MINUTES = 3;
/** Vocabulary List cards: recalled, revealed and graded in about 10 s each. */
const VOCABULARY_PER_MINUTE = 6;
/** The vocabulary step takes no more than this. */
const MAX_VOCABULARY_MINUTES = 2;
/** The grammar step takes no more of the session than this, so pronunciation stays the main thing. */
const GRAMMAR_SHARE = 0.2;
/** A conversation shorter than this hardly starts; one longer than this crowds out the rest of the day. */
export const TALK_MINUTES = { min: 4, max: 10 } as const;

export type PlanStep =
  /** A quick round: `words` due Word List words, then cards of `targets`, those without a step of their own. */
  | { kind: "warm-up"; minutes: number; cards: number; words: number; targets: string[] }
  /** Due words of the Vocabulary List, recalled without a recording. */
  | { kind: "vocabulary"; minutes: number; cards: number }
  /** A Target Check of a Consolidating or Mastered Target, or a Return Check of an active one. */
  | { kind: "check"; minutes: number; check: DueCheck }
  /** One Targeted Practice session of an active Target, on whatever rung it is by then. */
  | { kind: "target"; minutes: number; code: string }
  /** A session of an active Grammar Target on its rung, or a Target Check of one that finished the ladder. */
  | { kind: "grammar"; minutes: number; start: GrammarStart }
  /** `focusItems`: the codes it carries. They are part of it, never a step of their own. */
  | { kind: "conversation"; minutes: number; focusItems: readonly string[] }
  /** One of Phrase Sets, Three Ways, Retelling and Without the Word: at most one a session. */
  | { kind: "extra"; minutes: number; offer: ExtraOffer };

/**
 * The steps for the time available, in order: Return Checks after a break, a
 * warm-up, Target Checks, the active Targets (the one practised longest ago
 * first), grammar, a conversation, one more speaking exercise. When time is short a Target comes before the
 * conversation, and the conversation before a second Target. The grammar step
 * is there when its 3 minutes are at most a fifth of the session (15 minutes
 * and up), and then it comes before a second Target too. Target Checks take
 * spare time, then time from the warm-up, never from a Target; one that does
 * not fit stays due for the next session. The first speaking exercise that fits
 * gets its time in the same way, and only in a session with a conversation.
 * Due words of the Vocabulary List get a minute like a Target Check does, after the
 * checks, and a second one from spare time.
 * What is spare after that goes to due words, then to the conversation. The steps never add up to more than
 * `minutes`. Pure.
 */
export function buildPlan(input: {
  targets: readonly Pick<ActiveTarget, "code" | "sessions">[];
  /** As `checksForStart` gives them. */
  checks?: readonly DueCheck[];
  /** Due words for today (`sharedReviews().words`). */
  words?: number;
  /** Due Vocabulary List cards for today (`sharedReviews().vocabulary`). */
  vocabulary?: number;
  /** As `grammarForStart` gives it. */
  grammar?: GrammarStart | null;
  /** Codes of the Focus Items the next conversation carries (`RangeView.conversation`); a plan without a conversation leaves them out. */
  focusItems?: readonly string[];
  /** As `extraOffers` gives them, best first. */
  extras?: readonly ExtraOffer[];
  minutes: number;
}): PlanStep[] {
  const { targets, checks = [], words = 0, vocabulary = 0, grammar = null, focusItems = [], extras = [] } = input;
  const returning = checks.filter((c) => c.status === "active").slice(0, Math.floor(input.minutes / CHECK_MINUTES));
  // The rest is planned as a session that is shorter by the Return Checks.
  const minutes = input.minutes - returning.length * CHECK_MINUTES;
  const waiting = [...targets].sort((a, b) => lastPractised(a).localeCompare(lastPractised(b)));
  let warmUp = Math.min(minutes, minutes < 10 ? 1 : minutes < 20 ? 2 : 3);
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
  const hasGrammar = grammar !== null && GRAMMAR_MINUTES <= input.minutes * GRAMMAR_SHARE && left >= GRAMMAR_MINUTES;
  if (hasGrammar) left -= GRAMMAR_MINUTES;
  while (takeTarget());

  const dueNow: DueCheck[] = [];
  for (const check of checks.filter((c) => c.status !== "active")) {
    // Only the shortest session goes without a warm-up.
    if (left >= CHECK_MINUTES) left -= CHECK_MINUTES;
    else if (warmUp - CHECK_MINUTES >= (minutes < 10 ? 0 : 1)) warmUp -= CHECK_MINUTES;
    else break;
    dueNow.push(check);
  }
  let vocabularyMinutes = 0;
  if (vocabulary > 0) {
    if (left >= 1) left--, vocabularyMinutes++;
    else if (warmUp > 1) warmUp--, vocabularyMinutes++;
  }
  const extra = talks ? extras.find((e) => e.minutes <= left + Math.max(0, warmUp - 1)) : undefined;
  if (extra) {
    const spare = Math.min(left, extra.minutes);
    left -= spare;
    warmUp -= extra.minutes - spare;
  }
  while (left > 0 && vocabularyMinutes > 0 && vocabularyMinutes < MAX_VOCABULARY_MINUTES && vocabularyMinutes * VOCABULARY_PER_MINUTE < vocabulary) {
    vocabularyMinutes++;
    left--;
  }
  while (left > 0 && warmUp * CARDS_PER_MINUTE < Math.min(words, MAX_SESSION_WORDS)) {
    warmUp++;
    left--;
  }
  const talk = talks ? Math.min(TALK_MINUTES.max, TALK_MINUTES.min + left) : 0;
  // Without a conversation, the round has the time that is left.
  const round = talks ? warmUp : warmUp + left;
  const dueWords = Math.min(words, MAX_SESSION_WORDS);
  const cards = Math.min(Math.max(ROUND_CARDS, dueWords), Math.floor(round * CARDS_PER_MINUTE));
  // A round with neither words nor waiting Targets still warms up, with the Targets of this session.
  const trained = waiting.length > 0 || dueWords > 0 ? waiting : targets;
  const checkStep = (check: DueCheck): PlanStep => ({ kind: "check", minutes: CHECK_MINUTES, check });

  return [
    ...returning.map(checkStep),
    ...(round > 0 ? [{ kind: "warm-up", minutes: round, cards, words: Math.min(dueWords, cards), targets: trained.map((t) => t.code) } as const] : []),
    ...(vocabularyMinutes > 0 ? [{ kind: "vocabulary", minutes: vocabularyMinutes, cards: Math.min(vocabulary, vocabularyMinutes * VOCABULARY_PER_MINUTE) } as const] : []),
    ...dueNow.map(checkStep),
    ...chosen.map((code): PlanStep => ({ kind: "target", minutes: TARGET_MINUTES, code })),
    ...(hasGrammar ? [{ kind: "grammar", minutes: GRAMMAR_MINUTES, start: grammar } as const] : []),
    ...(talks ? [{ kind: "conversation", minutes: talk, focusItems } as const] : []),
    ...(extra ? [{ kind: "extra", minutes: extra.minutes, offer: extra } as const] : []),
  ];
}

/** ISO 8601, so it sorts as text; empty for a Target never practised, which goes first. */
function lastPractised({ sessions }: Pick<ActiveTarget, "sessions">): string {
  return sessions.at(-1)?.at ?? "";
}

export interface TargetProgress {
  /** As it stands now; as it was before for a Target that left the active ones. */
  target: TargetView;
  /** What the plan changed; "moved-down" is a failed Return Check, "started" a Target that took a free place, "returned" one that failed its check. */
  change: "none" | "practised" | "moved-up" | "moved-down" | "finished" | "started" | "returned";
}

/** What a plan did to the active Targets, for its end screen: those from before in their order, then new ones. Pure. */
export function planProgress(before: readonly TargetView[], after: readonly TargetView[]): TargetProgress[] {
  const known = before.map((old): TargetProgress => {
    const now = after.find((t) => t.code === old.code);
    // The only way out of the active Targets is off the top of the ladder.
    if (!now) return { target: old, change: "finished" };
    if (now.rungNumber > old.rungNumber) return { target: now, change: "moved-up" };
    if (now.rungNumber < old.rungNumber) return { target: now, change: "moved-down" };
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
  // A difficult talk is only ever picked by hand.
  return [...own, ...builtIn.filter((s) => s.area !== "difficult")]
    .map((scenario) => ({ scenario, rank: rank(scenario), order: random() }))
    .sort((a, b) => a.rank - b.rank || a.order - b.order)
    .map(({ scenario }) => scenario);
}
