// Stored Attempts and the state derived from them. The Worker writes these
// records to the private data repo; the app sends only submissions.
import type { Attempt, AttemptScores, PhonemeAlternative, PhonemeScore, WordErrorType, WordScore } from "./attempt";
import { SCHEMA_VERSION } from "./session";

/** Where an Attempt was recorded. Only natural speech (diagnosis, free practice) will feed the Error Profile. */
export const ACTIVITIES = [
  "scoring-test",
  "diagnosis",
  "targeted-practice",
  "free-practice",
  "target-check",
  "word-review",
] as const;
export type Activity = (typeof ACTIVITIES)[number];

/** What the app sends for one scored recording: scores and transcript, never audio. */
export interface AttemptSubmission {
  activity: Activity;
  /** How long the microphone streamed to Azure, for the monthly usage counter. */
  audioSeconds: number;
  attempt: Attempt;
}

/** One stored Attempt: append-only, never changed after it is written. */
export interface AttemptRecord extends AttemptSubmission {
  id: string;
  learnerId: string;
  schemaVersion: typeof SCHEMA_VERSION;
  /** ISO 8601, UTC, set by the Worker. */
  createdAt: string;
}

/** Azure Speech F0: 5 hours of audio a month. */
export const AZURE_F0_MONTHLY_SECONDS = 5 * 60 * 60;

/** Limits that keep one submission small; real Attempts are far below them. */
export const SUBMISSION_LIMITS = {
  attemptsPerRequest: 20,
  /** recognizeOnce stops after about 30 s of speech; a long silence before it still counts. */
  audioSeconds: 600,
  textLength: 2000,
  words: 300,
  phonemesPerWord: 40,
  alternativesPerPhoneme: 10,
  tokenLength: 64,
} as const;

/** A submission the schema refuses: unknown fields (such as audio), wrong types or sizes. */
export class InvalidSubmission extends Error {
  constructor(readonly path: string, problem: string) {
    super(`${path}: ${problem}`);
    this.name = "InvalidSubmission";
  }
}

/**
 * Reads the body of `POST /attempts`: `{ attempts: AttemptSubmission[] }`.
 * Every object must hold exactly the known fields, so audio (or anything else
 * unexpected) cannot be stored, under any name.
 */
export function parseSubmissions(body: unknown): AttemptSubmission[] {
  const root = object(body, "body", ["attempts"]);
  const list = array(root.attempts, "attempts", SUBMISSION_LIMITS.attemptsPerRequest);
  if (list.length === 0) throw new InvalidSubmission("attempts", "is empty");
  return list.map((item, i) => parseSubmission(item, `attempts[${i}]`));
}

/** Reads one stored record back, e.g. when rebuilding the state; same strictness as a submission. */
export function parseRecord(value: unknown, path = "record"): AttemptRecord {
  const raw = object(value, path, ["id", "learnerId", "schemaVersion", "createdAt", "activity", "audioSeconds", "attempt"]);
  if (raw.schemaVersion !== SCHEMA_VERSION) throw new InvalidSubmission(`${path}.schemaVersion`, "is not supported");
  const createdAt = text(raw.createdAt, `${path}.createdAt`, SUBMISSION_LIMITS.tokenLength);
  if (Number.isNaN(Date.parse(createdAt))) throw new InvalidSubmission(`${path}.createdAt`, "is not a date");
  const { activity, audioSeconds, attempt } = parseSubmission(
    { activity: raw.activity, audioSeconds: raw.audioSeconds, attempt: raw.attempt },
    path,
  );
  return {
    id: text(raw.id, `${path}.id`, SUBMISSION_LIMITS.tokenLength),
    learnerId: text(raw.learnerId, `${path}.learnerId`, SUBMISSION_LIMITS.tokenLength),
    schemaVersion: SCHEMA_VERSION,
    createdAt,
    activity,
    audioSeconds,
    attempt,
  };
}

/** A submission made into a record; the caller supplies the id and the time. */
export function toRecord(
  submission: AttemptSubmission,
  meta: { id: string; learnerId: string; createdAt: Date },
): AttemptRecord {
  return {
    id: meta.id,
    learnerId: meta.learnerId,
    schemaVersion: SCHEMA_VERSION,
    createdAt: meta.createdAt.toISOString(),
    ...submission,
  };
}

/** The UTC day of a record, `YYYY-MM-DD`: the unit Attempts are grouped by. */
export function dayOf(iso: string | Date): string {
  return new Date(iso).toISOString().slice(0, 10);
}

/** The UTC month, `YYYY-MM`: Azure's free allowance is monthly. */
export function monthOf(iso: string | Date): string {
  return new Date(iso).toISOString().slice(0, 7);
}

// ---- Derived state ----

/** What one day file adds up to. */
export interface DaySummary {
  attempts: number;
  /** Seconds of audio scored by Azure. */
  audioSeconds: number;
  /** createdAt of the day's latest record. */
  lastAt: string;
}

/**
 * The current state derived from all stored records. Rewritten on every write
 * and always rebuildable from the records with `deriveState`. Each day is
 * summarised from its whole day file, so summarising a day again never counts
 * a record twice. Later tickets add the Error Profile, Targets and schedules.
 */
export interface LearnerState {
  learnerId: string;
  schemaVersion: typeof SCHEMA_VERSION;
  /** By UTC day, `YYYY-MM-DD`. */
  days: Record<string, DaySummary>;
}

export interface AzureUsage {
  month: string;
  seconds: number;
  limitSeconds: number;
}

export function emptyState(learnerId: string): LearnerState {
  return { learnerId, schemaVersion: SCHEMA_VERSION, days: {} };
}

/** A day summarised from all of its records. */
export function summarizeDay(records: readonly AttemptRecord[]): DaySummary {
  let audioSeconds = 0;
  let lastAt = "";
  for (const record of records) {
    audioSeconds += record.audioSeconds;
    if (record.createdAt > lastAt) lastAt = record.createdAt;
  }
  return { attempts: records.length, audioSeconds: round(audioSeconds), lastAt };
}

/**
 * The state with one day replaced by the summary of all of that day's records
 * (the whole day file, not only new records). Pure: the old state is not changed.
 */
export function withDay(state: LearnerState, day: string, records: readonly AttemptRecord[]): LearnerState {
  const days = { ...state.days };
  if (records.length === 0) delete days[day];
  else days[day] = summarizeDay(records);
  return { ...state, days };
}

/** The state rebuilt from every stored record, in any order. */
export function deriveState(learnerId: string, records: readonly AttemptRecord[]): LearnerState {
  const byDay = new Map<string, AttemptRecord[]>();
  for (const record of records) {
    const day = dayOf(record.createdAt);
    byDay.set(day, [...(byDay.get(day) ?? []), record]);
  }
  let state = emptyState(learnerId);
  for (const [day, dayRecords] of [...byDay].sort(([a], [b]) => a.localeCompare(b))) {
    state = withDay(state, day, dayRecords);
  }
  return state;
}

/** All stored Attempts. */
export function attemptCount(state: LearnerState): number {
  return Object.values(state.days).reduce((sum, d) => sum + d.attempts, 0);
}

/** Azure audio used in the month of `now`, against the F0 allowance. */
export function azureUsage(state: LearnerState, now: Date): AzureUsage {
  const month = monthOf(now);
  const seconds = Object.entries(state.days)
    .filter(([day]) => day.startsWith(month))
    .reduce((sum, [, d]) => sum + d.audioSeconds, 0);
  return { month, seconds: round(seconds), limitSeconds: AZURE_F0_MONTHLY_SECONDS };
}

/** Reads a stored state document; null if it is not one this version understands. */
export function parseState(value: unknown): LearnerState | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Partial<LearnerState>;
  if (v.schemaVersion !== SCHEMA_VERSION || typeof v.learnerId !== "string") return null;
  if (typeof v.days !== "object" || v.days === null || Array.isArray(v.days)) return null;
  for (const [day, d] of Object.entries(v.days)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || typeof d !== "object" || d === null) return null;
    if (!isCount(d.attempts) || !isSeconds(d.audioSeconds) || typeof d.lastAt !== "string") return null;
  }
  return { learnerId: v.learnerId, schemaVersion: SCHEMA_VERSION, days: v.days };
}

function isCount(n: unknown): boolean {
  return typeof n === "number" && Number.isInteger(n) && n >= 0;
}

function isSeconds(n: unknown): boolean {
  return typeof n === "number" && Number.isFinite(n) && n >= 0;
}

/** Two decimals, so adding seconds does not pile up float noise in the stored file. */
function round(n: number): number {
  return Math.round(n * 100) / 100;
}

// ---- Strict readers ----

const ERROR_TYPES: readonly WordErrorType[] = [
  "None",
  "Omission",
  "Insertion",
  "Mispronunciation",
  "UnexpectedBreak",
  "MissingBreak",
  "Monotone",
];
const SCORE_KEYS = ["pronunciation", "accuracy", "fluency", "completeness", "prosody"] as const;

function parseSubmission(value: unknown, path: string): AttemptSubmission {
  const raw = object(value, path, ["activity", "audioSeconds", "attempt"]);
  const activity = oneOf(raw.activity, `${path}.activity`, ACTIVITIES);
  const audioSeconds = number(raw.audioSeconds, `${path}.audioSeconds`, 0, SUBMISSION_LIMITS.audioSeconds);
  return { activity, audioSeconds, attempt: parseAttempt(raw.attempt, `${path}.attempt`) };
}

function parseAttempt(value: unknown, path: string): Attempt {
  const raw = object(value, path, ["schemaVersion", "referenceText", "recognizedText", "scores", "words"]);
  if (raw.schemaVersion !== SCHEMA_VERSION) throw new InvalidSubmission(`${path}.schemaVersion`, "is not supported");
  const scoresRaw = object(raw.scores, `${path}.scores`, SCORE_KEYS);
  const scores = {} as AttemptScores;
  for (const key of SCORE_KEYS) {
    const p = `${path}.scores.${key}`;
    if (key === "completeness" || key === "prosody") {
      scores[key] = scoresRaw[key] === null ? null : number(scoresRaw[key], p, 0, 100);
    } else {
      scores[key] = number(scoresRaw[key], p, 0, 100);
    }
  }
  return {
    schemaVersion: SCHEMA_VERSION,
    referenceText: text(raw.referenceText, `${path}.referenceText`, SUBMISSION_LIMITS.textLength),
    recognizedText: text(raw.recognizedText, `${path}.recognizedText`, SUBMISSION_LIMITS.textLength),
    scores,
    words: array(raw.words, `${path}.words`, SUBMISSION_LIMITS.words).map((w, i) => parseWord(w, `${path}.words[${i}]`)),
  };
}

function parseWord(value: unknown, path: string): WordScore {
  const raw = object(value, path, ["word", "accuracy", "errorType", "phonemes"]);
  return {
    word: text(raw.word, `${path}.word`, SUBMISSION_LIMITS.tokenLength),
    accuracy: number(raw.accuracy, `${path}.accuracy`, 0, 100),
    errorType: oneOf(raw.errorType, `${path}.errorType`, ERROR_TYPES),
    phonemes: array(raw.phonemes, `${path}.phonemes`, SUBMISSION_LIMITS.phonemesPerWord).map((p, i) =>
      parsePhoneme(p, `${path}.phonemes[${i}]`),
    ),
  };
}

function parsePhoneme(value: unknown, path: string): PhonemeScore {
  const raw = object(value, path, ["phoneme", "accuracy", "alternatives"]);
  return {
    phoneme: text(raw.phoneme, `${path}.phoneme`, 8),
    accuracy: number(raw.accuracy, `${path}.accuracy`, 0, 100),
    alternatives: array(raw.alternatives, `${path}.alternatives`, SUBMISSION_LIMITS.alternativesPerPhoneme).map(
      (a, i) => parseAlternative(a, `${path}.alternatives[${i}]`),
    ),
  };
}

function parseAlternative(value: unknown, path: string): PhonemeAlternative {
  const raw = object(value, path, ["phoneme", "score"]);
  return { phoneme: text(raw.phoneme, `${path}.phoneme`, 8), score: number(raw.score, `${path}.score`, 0, 100) };
}

function object(value: unknown, path: string, keys: readonly string[]): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new InvalidSubmission(path, "is not an object");
  }
  const allowed = new Set(keys);
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) throw new InvalidSubmission(`${path}.${key}`, "is not allowed");
  }
  for (const key of keys) {
    if (!(key in value)) throw new InvalidSubmission(`${path}.${key}`, "is missing");
  }
  return value as Record<string, unknown>;
}

function array(value: unknown, path: string, max: number): unknown[] {
  if (!Array.isArray(value)) throw new InvalidSubmission(path, "is not a list");
  if (value.length > max) throw new InvalidSubmission(path, `has more than ${max} items`);
  return value;
}

function text(value: unknown, path: string, max: number): string {
  if (typeof value !== "string") throw new InvalidSubmission(path, "is not text");
  if (value.length > max) throw new InvalidSubmission(path, `is longer than ${max}`);
  return value;
}

function number(value: unknown, path: string, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    throw new InvalidSubmission(path, `is not a number from ${min} to ${max}`);
  }
  return value;
}

function oneOf<T extends string>(value: unknown, path: string, options: readonly T[]): T {
  if (typeof value !== "string" || !(options as readonly string[]).includes(value)) {
    throw new InvalidSubmission(path, `is not one of ${options.join(", ")}`);
  }
  return value as T;
}
