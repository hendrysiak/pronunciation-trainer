// One item reviewed with FSRS: a word of the Word List or an item of a Phrase
// Set. The caller turns its own result into a grade.
import { createEmptyCard, fsrs, State, type FSRS, type Grade } from "ts-fsrs";
import { dayOf } from "./records";

/** What FSRS remembers about one item, after its first review. */
export interface ReviewCard {
  /** UTC day it comes back, `YYYY-MM-DD`. */
  due: string;
  /** Days from the latest review to `due`. */
  interval: number;
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
  /** ISO 8601. */
  reviewedAt: string;
  /** Id of the latest review, so one sent again is counted once. */
  lastReview: string;
}

/** Built on first use. Whole days only: an item forgotten today comes back within the round, and then tomorrow. */
let scheduler: FSRS | undefined;

/**
 * The card after a review; `before` is null at the first one. The first review
 * of a day is the one that counts: an item said again right after a correction
 * shows that it was corrected, not that it was remembered. A review that does
 * not count gives back the same card. Pure.
 */
export function reviewCard(before: ReviewCard | null, review: { id: string; grade: Grade }, now: Date): ReviewCard {
  if (before && (before.lastReview === review.id || dayOf(before.reviewedAt) >= dayOf(now))) return before;
  scheduler ??= fsrs({ enable_short_term: false, enable_fuzz: false });
  const { card } = scheduler.next(
    before
      ? {
          due: new Date(`${before.due}T00:00:00Z`),
          stability: before.stability,
          difficulty: before.difficulty,
          elapsed_days: 0,
          scheduled_days: before.interval,
          learning_steps: 0,
          reps: before.reps,
          lapses: before.lapses,
          state: State.Review,
          last_review: new Date(before.reviewedAt),
        }
      : createEmptyCard(now),
    now,
    review.grade,
  );
  return {
    due: dayOf(card.due),
    interval: card.scheduled_days,
    stability: card.stability,
    difficulty: card.difficulty,
    reps: card.reps,
    lapses: card.lapses,
    reviewedAt: now.toISOString(),
    lastReview: review.id,
  };
}

/** Whether a stored value is a card. */
export function isReviewCard(value: unknown): value is ReviewCard {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const c = value as Record<string, unknown>;
  const isDate = (v: unknown) => typeof v === "string" && !Number.isNaN(Date.parse(v));
  return (
    isDate(c.due) &&
    isDate(c.reviewedAt) &&
    typeof c.lastReview === "string" &&
    [c.interval, c.stability, c.difficulty, c.reps, c.lapses].every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0)
  );
}
