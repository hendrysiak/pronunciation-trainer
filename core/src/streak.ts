// The day streak: which days count as practised, and how many in a row they
// make when one day off a week is allowed.
import { InvalidSubmission, dayOf, type LearnerState } from "./records";
import { ROUND_CARDS } from "./round";
import { SCHEMA_VERSION } from "./session";
import { addDays } from "./trend";

/** Exercise time after which a day counts even without a finished round of cards. */
export const PRACTICE_DAY_SECONDS = 5 * 60;
/** Days off in one week (Monday to Sunday) that do not break the streak. */
export const FREE_DAYS_A_WEEK = 1;
/** How late the app may report a day, e.g. one practised offline. */
export const MAX_LATE_DAYS = 30;

/** The days that count, kept as `practice-days.json`: one date a day, so it stays small for years. */
export interface LearnerPracticeDays {
  learnerId: string;
  schemaVersion: typeof SCHEMA_VERSION;
  /** Days in the Learner's own time zone, `YYYY-MM-DD`, sorted, each once. */
  days: string[];
}

/** Body of `GET /practice-days` and `POST /practice-days`. */
export interface PracticeDaysResponse {
  days: string[];
}

/**
 * The days practised before they were kept on their own, from the stored
 * Attempts: as many recordings as a round has cards, or 5 minutes of them.
 * These are UTC days, and time without a recording is not known.
 */
export function practiceDaysFromAttempts(state: Pick<LearnerState, "learnerId" | "days">): LearnerPracticeDays {
  const days = Object.entries(state.days)
    .filter(([, d]) => d.attempts >= ROUND_CARDS || d.audioSeconds >= PRACTICE_DAY_SECONDS)
    .map(([day]) => day)
    .sort();
  return { learnerId: state.learnerId, schemaVersion: SCHEMA_VERSION, days };
}

/** Reads the stored days back; null if they do not read. */
export function parsePracticeDays(value: unknown): LearnerPracticeDays | null {
  if (typeof value !== "object" || value === null) return null;
  const { learnerId, schemaVersion, days } = value as Partial<LearnerPracticeDays>;
  if (typeof learnerId !== "string" || schemaVersion !== SCHEMA_VERSION) return null;
  if (!Array.isArray(days) || !days.every(isDay)) return null;
  return { learnerId, schemaVersion, days: [...new Set(days)].sort() };
}

/**
 * Reads the body of `POST /practice-days`: `{ day }`. The day is the Learner's
 * own, which can be one ahead of the UTC day or behind it.
 */
export function parsePracticeDay(body: unknown, now: Date): string {
  const day = typeof body === "object" && body !== null && Object.keys(body).length === 1 ? (body as { day?: unknown }).day : undefined;
  if (!isDay(day)) throw new InvalidSubmission("day", "is not a date");
  const today = dayOf(now);
  if (day > addDays(today, 1)) throw new InvalidSubmission("day", "is in the future");
  if (day < addDays(today, -MAX_LATE_DAYS)) throw new InvalidSubmission("day", "is too long ago");
  return day;
}

/** The days with this one added; the same object if it is there already. Pure. */
export function addPracticeDay(practised: LearnerPracticeDays, day: string): LearnerPracticeDays {
  return practised.days.includes(day) ? practised : { ...practised, days: [...practised.days, day].sort() };
}

/** `off`: the free day; `open`: today, not counted yet; `none`: no practice, and no streak for it to belong to. */
export type StreakDayState = "done" | "off" | "open" | "ahead" | "none";

export interface DayStreak {
  /** Days practised in a row; the days off between them are not counted. */
  length: number;
  todayDone: boolean;
  /** True when this week's free day is used and today does not count yet: without practice today the streak ends. */
  endsToday: boolean;
  /** This week, Monday first. */
  week: { day: string; state: StreakDayState }[];
}

/**
 * The streak on `today` (the Learner's own day). One day off in each week,
 * Monday to Sunday, does not break it; a second one in the same week does.
 * Today never counts as a day off, because it is not over yet.
 */
export function dayStreak(practised: Iterable<string>, today: string): DayStreak {
  const done = new Set(practised);
  const todayDone = done.has(today);
  let length = todayDone ? 1 : 0;
  /** The first practised day of the streak. */
  let start = todayDone ? today : null;
  const earliest = [...done].reduce((a, b) => (b < a ? b : a), today);
  let week = mondayOf(today);
  let daysOff = 0;
  for (let day = addDays(today, -1); day >= earliest; day = addDays(day, -1)) {
    if (mondayOf(day) !== week) {
      week = mondayOf(day);
      daysOff = 0;
    }
    if (done.has(day)) {
      length++;
      start = day;
    } else if (++daysOff > FREE_DAYS_A_WEEK) break;
  }

  const monday = mondayOf(today);
  const state = (day: string): StreakDayState => {
    if (done.has(day)) return "done";
    if (day === today) return "open";
    if (day > today) return "ahead";
    return start !== null && day > start ? "off" : "none";
  };
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i)).map((day) => ({ day, state: state(day) }));
  const usedThisWeek = days.filter((d) => d.state === "off").length;
  return { length, todayDone, endsToday: length > 0 && !todayDone && usedThisWeek >= FREE_DAYS_A_WEEK, week: days };
}

/** The Monday of the week a day is in. */
function mondayOf(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return addDays(day, -((weekday + 6) % 7));
}

function isDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const at = Date.parse(`${value}T00:00:00Z`);
  // Date.parse can roll 2026-02-30 over to March.
  return !Number.isNaN(at) && dayOf(new Date(at)) === value;
}
