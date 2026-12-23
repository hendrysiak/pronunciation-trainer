// What the Learner has read: where they are in each book, time and words by
// day, Comprehension Checks, and when a book was last used for speaking. Shown
// as a habit, never as a grade.
import type { AnswerResult, CheckAnswers } from "./comprehension";
import { dayOf, InvalidSubmission } from "./records";
import { SCHEMA_VERSION } from "./session";
import { parseRecordId, readFields } from "./transcript";

export const READING_EXERCISES = ["aloud", "shadow"] as const;
export type ReadingExercise = (typeof READING_EXERCISES)[number];

export interface BookProgress {
  chapter: number;
  paragraph: number;
  /** ISO 8601, when it was last read. */
  at: string;
  seconds: number;
  words: number;
}

export interface CheckRecord {
  id: string;
  book: string;
  chapter: number;
  /** ISO 8601. */
  at: string;
  correct: number;
  total: number;
}

/** One document in the data repo. */
export interface LearnerReading {
  learnerId: string;
  schemaVersion: typeof SCHEMA_VERSION;
  /** By book id. */
  books: Record<string, BookProgress>;
  /** By the Learner's own day; the last KEPT_READING_DAYS only. */
  days: Record<string, { seconds: number; words: number }>;
  /** Oldest first; the last MAX_KEPT_READING_CHECKS only. */
  checks: CheckRecord[];
  /** When a paragraph was last read aloud and shadowed (ISO 8601). */
  exercises: Partial<Record<ReadingExercise, string>>;
  /** Ids of the latest reports, so one sent again is counted once. */
  reports: string[];
}

/** Body of `GET /reading/progress` and of every change to it. */
export interface ReadingResponse {
  reading: LearnerReading;
}

/** Body of the answer to `POST /reading/checks`. */
export interface CheckAnswersResponse {
  results: AnswerResult[];
  /** Null when the answers are marked but the result could not be stored. */
  reading: LearnerReading | null;
}

export const KEPT_READING_DAYS = 366;
export const MAX_KEPT_READING_CHECKS = 200;
const KEPT_REPORTS = 30;

export function emptyReading(learnerId: string): LearnerReading {
  return { learnerId, schemaVersion: SCHEMA_VERSION, books: {}, days: {}, checks: [], exercises: {}, reports: [] };
}

/** The body of `POST /reading/progress`: what was read since the last report. */
export interface ReadingReport {
  /** Chosen by the app. */
  id: string;
  /** The day where the Learner is, `YYYY-MM-DD`. */
  day: string;
  book: string;
  /** Where they are now. */
  chapter: number;
  paragraph: number;
  seconds: number;
  words: number;
  /** An exercise done with the book. */
  exercise: ReadingExercise | null;
}

/** Reads `POST /reading/progress`. Throws InvalidSubmission. */
export function parseReadingReport(body: unknown, now: Date): ReadingReport {
  const o = readFields(body, "body", ["id", "day", "book", "chapter", "paragraph", "seconds", "words", "exercise"]);
  if (typeof o.book !== "string" || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(o.book)) throw new InvalidSubmission("book", "is not a book id");
  const count = (key: string, max: number) => {
    const n = o[key];
    if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > max) throw new InvalidSubmission(key, `must be a number from 0 to ${max}`);
    return Math.round(n);
  };
  const { day, exercise } = o;
  // One day either way, for the Learner's time zone; a month back, for a report that waited offline.
  const near = typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) ? (Date.parse(`${day}T00:00:00Z`) - Date.parse(`${dayOf(now)}T00:00:00Z`)) / 86_400_000 : NaN;
  if (!(near >= -31 && near <= 1)) throw new InvalidSubmission("day", "is not a day of the last month");
  if (exercise !== null && !(READING_EXERCISES as readonly unknown[]).includes(exercise)) throw new InvalidSubmission("exercise", "is not known");
  return {
    id: parseRecordId(o.id),
    day: day as string,
    book: o.book,
    chapter: count("chapter", 2000),
    paragraph: count("paragraph", 100_000),
    seconds: count("seconds", 86_400),
    words: count("words", 200_000),
    exercise: exercise as ReadingExercise | null,
  };
}

/** Adds a report; one counted before changes nothing. Pure. */
export function addReadingReport(reading: LearnerReading, report: ReadingReport, now: Date): LearnerReading {
  if (reading.reports.includes(report.id)) return reading;
  const at = now.toISOString();
  const book = own(reading.books, report.book) ?? { seconds: 0, words: 0 };
  const day = own(reading.days, report.day) ?? { seconds: 0, words: 0 };
  const days = Object.entries({ ...reading.days, [report.day]: { seconds: day.seconds + report.seconds, words: day.words + report.words } });
  return {
    ...reading,
    books: {
      ...reading.books,
      [report.book]: { chapter: report.chapter, paragraph: report.paragraph, at, seconds: book.seconds + report.seconds, words: book.words + report.words },
    },
    days: Object.fromEntries(days.sort(([a], [b]) => a.localeCompare(b)).slice(-KEPT_READING_DAYS)),
    exercises: report.exercise ? { ...reading.exercises, [report.exercise]: at } : reading.exercises,
    reports: [...reading.reports, report.id].slice(-KEPT_REPORTS),
  };
}

/** Adds a Comprehension Check; one counted before changes nothing. Pure. */
export function addReadingCheck(reading: LearnerReading, check: Pick<CheckAnswers, "id" | "book" | "chapter">, results: readonly AnswerResult[], now: Date): LearnerReading {
  if (reading.checks.some((c) => c.id === check.id)) return reading;
  const record: CheckRecord = { id: check.id, book: check.book, chapter: check.chapter, at: now.toISOString(), correct: results.filter((r) => r.correct).length, total: results.length };
  return { ...reading, checks: [...reading.checks, record].slice(-MAX_KEPT_READING_CHECKS) };
}

/** The book read last, with where the Learner is in it; null before the first one. */
export function currentBook(reading: Pick<LearnerReading, "books">): ({ id: string } & BookProgress) | null {
  const [latest] = Object.entries(reading.books).sort(([, a], [, b]) => b.at.localeCompare(a.at));
  return latest ? { id: latest[0], ...latest[1] } : null;
}

export interface ReadingStats {
  /** Of the last 7 days, today included. */
  week: { seconds: number; words: number };
  /** Of the days kept. */
  total: { seconds: number; words: number };
  /** Of the last ten checks: right answers and questions. */
  checks: { count: number; correct: number; total: number };
}

/** `today` is the Learner's own day. */
export function readingStats(reading: LearnerReading, today: string): ReadingStats {
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - 6 * 86_400_000).toISOString().slice(0, 10);
  const sum = (days: readonly { seconds: number; words: number }[]) => days.reduce((a, b) => ({ seconds: a.seconds + b.seconds, words: a.words + b.words }), { seconds: 0, words: 0 });
  const latest = reading.checks.slice(-10);
  return {
    week: sum(Object.entries(reading.days).flatMap(([day, d]) => (day >= from ? [d] : []))),
    total: sum(Object.values(reading.days)),
    checks: { count: reading.checks.length, correct: latest.reduce((n, c) => n + c.correct, 0), total: latest.reduce((n, c) => n + c.total, 0) },
  };
}

/** Faster than this is skimming, so the words are not counted as read. */
const FASTEST_WORDS_PER_SECOND = 400 / 60;

/** How many of the words that went by can have been read in this time. */
export function readableWords(words: number, seconds: number): number {
  return Math.min(words, Math.round(seconds * FASTEST_WORDS_PER_SECOND));
}

/** Reads the stored document; null if it is not one, so the caller never writes over it. */
export function parseReading(value: unknown): LearnerReading | null {
  if (!isRecord(value) || value.schemaVersion !== SCHEMA_VERSION || typeof value.learnerId !== "string") return null;
  const isCount = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n >= 0;
  const isDate = (v: unknown) => typeof v === "string" && !Number.isNaN(Date.parse(v));
  const { books, days, checks, exercises, reports } = value;
  if (!isRecord(books) || !Object.values(books).every((b) => isRecord(b) && [b.chapter, b.paragraph, b.seconds, b.words].every(isCount) && isDate(b.at))) return null;
  if (!isRecord(days) || !Object.values(days).every((d) => isRecord(d) && isCount(d.seconds) && isCount(d.words))) return null;
  if (!Array.isArray(checks) || !checks.every((c) => isRecord(c) && typeof c.id === "string" && typeof c.book === "string" && isDate(c.at) && [c.chapter, c.correct, c.total].every(isCount))) return null;
  if (!isRecord(exercises) || !Object.values(exercises).every(isDate)) return null;
  if (!Array.isArray(reports) || !reports.every((r) => typeof r === "string")) return null;
  return value as unknown as LearnerReading;
}

function own<T>(map: Readonly<Record<string, T>>, key: string): T | undefined {
  return Object.hasOwn(map, key) ? map[key] : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
