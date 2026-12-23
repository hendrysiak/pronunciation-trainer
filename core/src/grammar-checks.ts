// What happens to a Grammar Target after the Grammar Ladder: the same Target
// Checks at growing intervals as for pronunciation Targets (target-checks.ts),
// made of sentences to correct aloud. Also the grammar step of the daily plan,
// and the errors of a conversation as exercises.
import type { GrammarCatalogue } from "./content/grammar";
import { MIN_GRAMMAR_OPPORTUNITIES, type GrammarCounts, type LearnerGrammar } from "./grammar";
import {
  itemOf,
  MIN_GRAMMAR_SESSION_ITEMS,
  parseAnswers,
  readGrammarExercise,
  rungPatterns,
  scoreGrammarSession,
  selectGrammarTargets,
  type GrammarAnswer,
  type GrammarExercise,
  type GrammarTargetView,
  type LearnerGrammarTargets,
} from "./grammar-practice";
import { dayOf } from "./records";
import { CHECK_WEEKS, dueParked, nextCheckOn, rateIsRising, recordParkedCheck, type DueParked } from "./target-checks";
import type { TargetCheck } from "./targets";
import { parseRecordId, plainWords, readFields } from "./transcript";

/** Sentences in a Target Check: as few as a session can have, so 4 of 5 pass it. */
export const GRAMMAR_CHECK_ITEMS = MIN_GRAMMAR_SESSION_ITEMS;

export type DueGrammarCheck = DueParked & { title: string };

/** The Grammar Targets that finished the ladder, as the grammar screen shows them. */
export interface ParkedGrammar {
  /** The one checked soonest first. */
  consolidating: { code: string; title: string; checksPassed: number; checkCount: number; nextCheckOn: string }[];
  /** The one checked longest ago first. */
  mastered: { code: string; title: string; checkedOn: string }[];
  /** Checks that can be done now, the most overdue first. */
  due: DueGrammarCheck[];
}

/** What the grammar step of 'Start' does: a Target Check, or a session of an active Target. */
export type GrammarStart = { kind: "check"; check: DueGrammarCheck } | { kind: "practice"; code: string };

/**
 * The Target Checks due at `now`. A check comes early when the error is back in
 * the Grammar Profile's counts (what the Learner said and wrote) by more than chance.
 */
export function dueGrammarChecks(targets: LearnerGrammarTargets, days: LearnerGrammar["days"], catalogue: GrammarCatalogue, now: Date): DueGrammarCheck[] {
  const isRising = (t: Parameters<typeof nextCheckOn>[0]) => rateIsRising(days, (day) => day[t.code], t, now, MIN_GRAMMAR_OPPORTUNITIES);
  return dueParked(targets, isRising, now).flatMap((due) => {
    const title = titleOf(catalogue, due.code);
    return title === null ? [] : { ...due, title };
  });
}

export function parkedGrammar(targets: LearnerGrammarTargets, days: LearnerGrammar["days"], catalogue: GrammarCatalogue, now: Date): ParkedGrammar {
  const due = dueGrammarChecks(targets, days, catalogue, now);
  const titled = <T extends { code: string }>(list: readonly T[]) =>
    list.flatMap((t) => {
      const title = titleOf(catalogue, t.code);
      return title === null ? [] : { ...t, title };
    });
  return {
    consolidating: titled(targets.consolidating)
      .map((t) => ({
        code: t.code,
        title: t.title,
        checksPassed: t.passed,
        checkCount: CHECK_WEEKS.length,
        nextCheckOn: due.find((d) => d.code === t.code)?.dueOn ?? nextCheckOn(t),
      }))
      .sort((a, b) => a.nextCheckOn.localeCompare(b.nextCheckOn)),
    mastered: titled(targets.mastered)
      .map((t) => ({ code: t.code, title: t.title, checkedOn: dayOf(t.checkedAt) }))
      .sort((a, b) => a.checkedOn.localeCompare(b.checkedOn)),
    due,
  };
}

/**
 * The grammar step of 'Start': the most overdue check, at most one a day, or
 * else a session of the active Target practised longest ago.
 */
export function grammarForStart(targets: LearnerGrammarTargets, due: readonly DueGrammarCheck[], now: Date): GrammarStart | null {
  const today = dayOf(now);
  const check = due[0];
  if (check && !targets.checks.some((c) => dayOf(c.at) === today)) return { kind: "check", check };
  const last = (t: LearnerGrammarTargets["active"][number]) => t.sessions.at(-1)?.at ?? "";
  const next = [...targets.active].sort((a, b) => last(a).localeCompare(last(b)))[0];
  return next ? { kind: "practice", code: next.code } : null;
}

/** One finished Target Check: sentences of the "say" rung. */
export interface GrammarCheckSubmission {
  id: string;
  code: string;
  answers: GrammarAnswer[];
}

/** Body of the answer to `POST /grammar/target-checks`. */
export interface GrammarTargetCheckResponse {
  /** Its score is the share of right answers, in percent. */
  check: TargetCheck;
  targets: GrammarTargetView[];
}

/** Reads the body of `POST /grammar/target-checks`: `{ id, code, answers }`. Throws InvalidSubmission. */
export function parseGrammarTargetCheck(body: unknown, catalogue: GrammarCatalogue): GrammarCheckSubmission {
  const o = readFields(body, "body", ["id", "code", "answers"]);
  const item = itemOf(o.code, catalogue);
  return { id: parseRecordId(o.id), code: item.code, answers: parseAnswers(o.answers, item, "say", GRAMMAR_CHECK_ITEMS) };
}

/**
 * Scores a due check and moves its Target like a pronunciation Target
 * (`recordParkedCheck`). One that fails as consolidating takes a free place at
 * once, or waits for one ahead of new errors. Pure.
 */
export function recordGrammarCheck(
  targets: LearnerGrammarTargets,
  due: Pick<DueGrammarCheck, "code" | "early">,
  { id, answers }: GrammarCheckSubmission,
  now: Date,
): { targets: LearnerGrammarTargets; check: TargetCheck } {
  const { correct, total, passed } = scoreGrammarSession({ id, rung: "say", answers }, now);
  const moved = recordParkedCheck(targets, due, { id, score: Math.round((100 * correct) / total), passed }, now);
  return { ...moved, targets: selectGrammarTargets(moved.targets, null, now) };
}

// ---- After a conversation ----

/** Sentences in the exercise after a conversation: two or three minutes. */
export const MAX_CAUGHT_MISTAKES = 5;
/** The part of the rule shown with a wrong answer. */
const SHORT_RULE = 300;

/** One of the Learner's own sentences to put right. */
export interface CaughtMistake {
  code: string;
  title: string;
  exercise: GrammarExercise;
}

/**
 * The errors Claude found in a conversation as exercises: say your own sentence
 * again, corrected. The most important errors first, each sentence once, and
 * none that would not make an exercise (e.g. very long).
 */
export function caughtMistakes(catalogue: GrammarCatalogue, counts: GrammarCounts): CaughtMistake[] {
  const seen = new Set<string>();
  // One error of each item first, so that one habit does not fill the exercise.
  const byItem = catalogue.items.map((item) => {
    const pattern = rungPatterns(item, "say").find((p) => p.kind === "correct");
    return (counts[item.code]?.examples ?? []).flatMap(({ sentence, corrected }): CaughtMistake[] => {
      const exercise = pattern && readGrammarExercise(item, "say", { pattern: pattern.id, prompt: sentence.trim(), answer: corrected.trim(), why: shortRule(item.explanation) });
      return exercise ? [{ code: item.code, title: item.title, exercise }] : [];
    });
  });
  const rounds = Math.max(0, ...byItem.map((list) => list.length));
  return Array.from({ length: rounds }, (_, i) => byItem.flatMap((list) => list[i] ?? []))
    .flat()
    .filter(({ exercise }) => {
      const words = plainWords(exercise.prompt);
      return !seen.has(words) && seen.add(words);
    })
    .slice(0, MAX_CAUGHT_MISTAKES);
}

/** The first sentences of a rule, up to SHORT_RULE characters; at least one. */
export function shortRule(explanation: string): string {
  const [first = "", ...rest] = explanation.split(/(?<=[.!?])\s+(?=\p{Lu})/u);
  let short = first;
  for (const sentence of rest) {
    if (short.length + 1 + sentence.length > SHORT_RULE) break;
    short += ` ${sentence}`;
  }
  return short;
}

function titleOf(catalogue: GrammarCatalogue, code: string): string | null {
  return catalogue.items.find((i) => i.code === code)?.title ?? null;
}
