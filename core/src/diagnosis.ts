// A Pronunciation Diagnosis: its plan (passage chunks, Word List words, a
// free-speech topic), which parts are done, the two practice answers, and the
// rules for resuming and completing it. The Worker stores one record per
// diagnosis in the data repo and changes it only through these functions.
import { Reader } from "./content/reader";
import type { Passage } from "./content/passage";
import type { FreshPassage } from "./fresh-passage";
import type { WordList } from "./content/word-list";
import type { Attempt } from "./attempt";
import { InvalidSubmission, parseSubmissions, SUBMISSION_LIMITS, dayOf, type Activity, type AttemptSubmission } from "./records";
import { SCHEMA_VERSION } from "./session";
import type { Targets } from "./targets";
import type { DiagnosisResults } from "./trend";
import { freshWordErrors, type WordErrors } from "./whisper";

/** "How often do people ask you to repeat?" */
export const REPEAT_REQUESTS = ["never", "rarely", "sometimes", "often"] as const;
export type RepeatRequests = (typeof REPEAT_REQUESTS)[number];
/** Confidence when speaking English, from 1 to 5. */
export const CONFIDENCE_RANGE = { min: 1, max: 5 } as const;
/** Word List words said in one recording, so 52 words take 13 recordings, not 52. */
export const WORDS_PER_RECORDING = 4;
/** Free speech lasts 1–2 minutes: the app suggests the minimum and stops at the maximum. */
export const FREE_SPEECH_SECONDS = { min: 60, max: 120 } as const;

export interface Topic {
  id: string;
  prompt: string;
}

export interface Topics {
  version: number;
  topics: Topic[];
}

/** Reads and validates the free-speech topics. */
export function loadTopics(data: unknown): Topics {
  const r = new Reader();
  const root = r.object(data, "topics");
  r.noExtraKeys(root, ["version", "topics"], "topics");
  const version = r.number(root.version, "topics.version", { integer: true, min: 1 });
  const topics = r.array(
    root.topics,
    "topics.topics",
    (v, p) => {
      const o = r.object(v, p);
      r.noExtraKeys(o, ["id", "prompt"], p);
      return { id: r.string(o.id, `${p}.id`), prompt: r.string(o.prompt, `${p}.prompt`) };
    },
    { minLength: 1 },
  );
  r.throwIfAny("Free-speech topics");
  return { version, topics };
}

/** The two Fresh Passage recordings kept for the optional human rating. */
export const RECORDING_SLOTS = ["baseline", "six-month"] as const;
export type RecordingSlot = (typeof RECORDING_SLOTS)[number];

/** Whisper's check of one Fresh Passage chunk. */
export interface FreshCheck extends WordErrors {
  /** The chunk. */
  index: number;
  transcript: string;
}

/** What one diagnosis asks for; fixed when it starts, so resuming shows the same parts. */
export interface DiagnosisPlan {
  passageVersion: number;
  chunkCount: number;
  /** The Fresh Passage read after the Diagnostic Passage; null if none could be made. */
  fresh: { id: string; chunkCount: number } | null;
  /** Which human-rating recording the Fresh Passage audio is kept for; null: the audio is discarded. */
  keepRecording: RecordingSlot | null;
  wordListVersion: number;
  /** The Word List words said in each recording. Empty when there are none to say. */
  wordGroups: string[][];
  topic: Topic;
}

export interface DiagnosisAnswers {
  repeatRequests: RepeatRequests;
  confidence: number;
}

export interface DiagnosisRecord {
  id: string;
  learnerId: string;
  schemaVersion: typeof SCHEMA_VERSION;
  /** ISO 8601, UTC. A diagnosis can be resumed on the UTC day it started. */
  createdAt: string;
  updatedAt: string;
  /** The Error Catalogue version its Attempts are detected with. */
  catalogueVersion: number;
  plan: DiagnosisPlan;
  /** Parts done. The Fresh Passage's chunks are kept apart from the Diagnostic Passage's. */
  done: { chunks: number[]; freshChunks: number[]; wordGroups: number[]; freeSpeech: boolean };
  /** Whisper's checks of the Fresh Passage chunks, by chunk; a chunk whose check failed is missing. */
  freshChecks: FreshCheck[];
  answers: DiagnosisAnswers | null;
  completedAt: string | null;
}

/** A diagnosis as the derived state lists it. */
export interface DiagnosisSummary {
  id: string;
  createdAt: string;
  completedAt: string | null;
  passageVersion: number;
  recording: RecordingSlot | null;
  /** Whisper's word errors on the Fresh Passage; null when it was not checked. */
  whisper: WordErrors | null;
  answers: DiagnosisAnswers | null;
  /** What it measured, from its Attempts; null until it is completed. */
  results: DiagnosisResults | null;
}

export type DiagnosisPart =
  | { kind: "chunk"; index: number }
  | { kind: "fresh"; index: number }
  | { kind: "words"; index: number }
  | { kind: "free-speech" };
export type DiagnosisStep = DiagnosisPart | { kind: "questions" } | { kind: "finish" };

/**
 * The plan of a new diagnosis. The first diagnosis says every Word List word
 * that is not `reviewOnly`; later ones say those of the active Targets (all of
 * them if there are no Targets yet), unless a Skills Audit asks for all. Topics are used in turn.
 */
export function planDiagnosis(input: {
  passage: Passage;
  /** The Fresh Passage made for this diagnosis, if any. */
  fresh: FreshPassage | null;
  wordList: WordList;
  topics: Topics;
  targets: Targets;
  /** Diagnoses completed before this one. */
  completed: number;
  /** Say every word, whatever the Targets: Part A of a Skills Audit. */
  allWords?: boolean;
  /** From `recordingSlot`; without a Fresh Passage there is nothing to keep. */
  keepRecording: RecordingSlot | null;
}): DiagnosisPlan {
  const { passage, fresh, wordList, topics, targets, completed, allWords = false, keepRecording } = input;
  const targetCodes = new Set(targets.active.map((t) => t.code));
  const measured = wordList.words.filter((w) => !w.reviewOnly);
  const words =
    allWords || completed === 0 || targetCodes.size === 0
      ? measured
      : measured.filter((w) => w.codes.some((c) => targetCodes.has(c)));
  const wordGroups: string[][] = [];
  for (let i = 0; i < words.length; i += WORDS_PER_RECORDING) {
    wordGroups.push(words.slice(i, i + WORDS_PER_RECORDING).map((w) => w.word));
  }
  return {
    passageVersion: passage.version,
    chunkCount: passage.chunks.length,
    fresh: fresh && { id: fresh.id, chunkCount: fresh.chunks.length },
    keepRecording: fresh && keepRecording,
    wordListVersion: wordList.version,
    wordGroups,
    topic: topics.topics[completed % topics.topics.length]!,
  };
}

export function newDiagnosis(
  plan: DiagnosisPlan,
  meta: { id: string; learnerId: string; catalogueVersion: number; now: Date },
): DiagnosisRecord {
  const at = meta.now.toISOString();
  return {
    id: meta.id,
    learnerId: meta.learnerId,
    schemaVersion: SCHEMA_VERSION,
    createdAt: at,
    updatedAt: at,
    catalogueVersion: meta.catalogueVersion,
    plan,
    done: { chunks: [], freshChunks: [], wordGroups: [], freeSpeech: false },
    freshChecks: [],
    answers: null,
    completedAt: null,
  };
}

/** The first unfinished part, in the order Diagnostic Passage, Fresh Passage, words, free speech, questions. */
export function nextStep(record: DiagnosisRecord): DiagnosisStep {
  const { plan, done } = record;
  for (let index = 0; index < plan.chunkCount; index++) {
    if (!done.chunks.includes(index)) return { kind: "chunk", index };
  }
  for (let index = 0; index < (plan.fresh?.chunkCount ?? 0); index++) {
    if (!done.freshChunks.includes(index)) return { kind: "fresh", index };
  }
  for (let index = 0; index < plan.wordGroups.length; index++) {
    if (!done.wordGroups.includes(index)) return { kind: "words", index };
  }
  if (!done.freeSpeech) return { kind: "free-speech" };
  if (!record.answers) return { kind: "questions" };
  return { kind: "finish" };
}

/** Parts done out of all parts (questions count as one), for a progress bar. */
export function diagnosisProgress(record: DiagnosisRecord): { done: number; total: number } {
  const { plan, done } = record;
  return {
    done:
      done.chunks.length + done.freshChunks.length + done.wordGroups.length + (done.freeSpeech ? 1 : 0) + (record.answers ? 1 : 0),
    total: plan.chunkCount + (plan.fresh?.chunkCount ?? 0) + plan.wordGroups.length + 2,
  };
}

/** Not completed, and started on the same UTC day as `now`. */
export function isResumable(record: Pick<DiagnosisRecord, "createdAt" | "completedAt">, now: Date): boolean {
  return record.completedAt === null && dayOf(record.createdAt) === dayOf(now);
}

/** The chunks a scripted part is read from: the Diagnostic Passage's or the Fresh Passage's. */
export interface DiagnosisTexts {
  passage: Pick<Passage, "chunks">;
  fresh: Pick<FreshPassage, "chunks"> | null;
}

/** The text read for a scripted part: a passage chunk, or a group of words. */
export function referenceText(part: Exclude<DiagnosisPart, { kind: "free-speech" }>, plan: DiagnosisPlan, texts: DiagnosisTexts): string {
  if (part.kind === "chunk") return texts.passage.chunks[part.index]!.text;
  if (part.kind === "fresh") return texts.fresh!.chunks[part.index]!.text;
  return `${plan.wordGroups[part.index]!.join(", ")}.`;
}

/** A short name for a part, stored on its Attempts (e.g. `chunk-3`, `fresh-0`, `free-speech`). */
export function partKey(part: DiagnosisPart): string {
  return part.kind === "free-speech" ? part.kind : `${part.kind}-${part.index}`;
}

/**
 * The Attempts to submit for free speech (a diagnosis part or a conversation utterance), from the segments Azure's
 * continuous recognition scored (one per phrase). Unscripted: each Attempt's
 * reference is the transcript Azure recognised. More segments than `max` (by
 * default, what one request takes) are joined in neighbouring groups, with scores weighted by word count.
 */
export function freeSpeechSubmissions(
  segments: readonly { attempt: Attempt; audioSeconds: number }[],
  activity: Activity = "diagnosis",
  max: number = SUBMISSION_LIMITS.attemptsPerRequest,
): AttemptSubmission[] {
  const size = Math.max(1, Math.ceil(segments.length / max));
  const out: AttemptSubmission[] = [];
  for (let i = 0; i < segments.length; i += size) {
    const group = segments.slice(i, i + size);
    const attempt = joinAttempts(group.map((g) => g.attempt));
    const audioSeconds = Math.min(SUBMISSION_LIMITS.audioSeconds, Math.round(group.reduce((s, g) => s + g.audioSeconds, 0) * 10) / 10);
    out.push({ activity, audioSeconds, attempt: { ...attempt, referenceText: attempt.recognizedText } });
  }
  return out;
}

function joinAttempts(attempts: readonly Attempt[]): Attempt {
  if (attempts.length === 1) return attempts[0]!;
  const weights = attempts.map((a) => Math.max(1, a.words.length));
  const mean = (pick: (a: Attempt) => number | null): number | null => {
    const known = attempts.map((a, i) => [pick(a), weights[i]!] as const).filter(([v]) => v !== null) as [number, number][];
    if (known.length === 0) return null;
    const w = known.reduce((s, [, k]) => s + k, 0);
    return Math.round((known.reduce((s, [v, k]) => s + v * k, 0) / w) * 10) / 10;
  };
  const recognizedText = attempts.map((a) => a.recognizedText).join(" ");
  return {
    schemaVersion: attempts[0]!.schemaVersion,
    referenceText: recognizedText,
    recognizedText,
    scores: {
      pronunciation: mean((a) => a.scores.pronunciation)!,
      accuracy: mean((a) => a.scores.accuracy)!,
      fluency: mean((a) => a.scores.fluency)!,
      completeness: mean((a) => a.scores.completeness),
      prosody: mean((a) => a.scores.prosody),
    },
    words: attempts.flatMap((a) => a.words),
  };
}

/** `results` come from the diagnosis's Attempts (`diagnosisResults`) and count only once it is completed. */
export function diagnosisSummary(record: DiagnosisRecord, results: DiagnosisResults | null): DiagnosisSummary {
  return {
    id: record.id,
    createdAt: record.createdAt,
    completedAt: record.completedAt,
    passageVersion: record.plan.passageVersion,
    recording: record.plan.keepRecording,
    whisper: freshWordErrors(record),
    answers: record.answers,
    results: record.completedAt === null ? null : results,
  };
}

export type DiagnosisUpdate =
  | { kind: "part"; part: DiagnosisPart; attempts: AttemptSubmission[] }
  | { kind: "answers"; answers: DiagnosisAnswers }
  | { kind: "complete" };

/**
 * Reads the body of `PATCH /diagnoses/:id`, one of:
 * `{ part, attempts }` (a recorded part with its scored Attempts),
 * `{ answers: { repeatRequests, confidence } }` or `{ complete: true }`.
 * A scripted part takes exactly one Attempt of its own text; its annotations
 * come from the passage, not from the app. Throws InvalidSubmission.
 */
export function parseDiagnosisUpdate(body: unknown, record: DiagnosisRecord, texts: DiagnosisTexts): DiagnosisUpdate {
  if (typeof body !== "object" || body === null || Array.isArray(body)) throw new InvalidSubmission("body", "is not an object");
  const keys = Object.keys(body).sort().join(",");
  const raw = body as Record<string, unknown>;
  if (keys === "complete") {
    if (raw.complete !== true) throw new InvalidSubmission("complete", "must be true");
    return { kind: "complete" };
  }
  if (keys === "answers") return { kind: "answers", answers: parseAnswers(raw.answers) };
  if (keys !== "attempts,part") throw new InvalidSubmission("body", "must hold part and attempts, answers, or complete");

  const part = parsePart(raw.part, record.plan);
  const attempts = parseSubmissions({ attempts: raw.attempts });
  attempts.forEach((a, i) => {
    if (a.activity !== "diagnosis") throw new InvalidSubmission(`attempts[${i}].activity`, "must be diagnosis");
  });
  if (part.kind === "free-speech") return { kind: "part", part, attempts: attempts.map(({ annotations: _, ...a }) => a) };

  if (attempts.length !== 1) throw new InvalidSubmission("attempts", "must hold exactly one Attempt for this part");
  const expected = referenceText(part, record.plan, texts);
  const { annotations: _, ...attempt } = attempts[0]!;
  if (attempt.attempt.referenceText !== expected) {
    throw new InvalidSubmission("attempts[0].attempt.referenceText", "is not the text of this part");
  }
  const chunk =
    part.kind === "chunk" ? texts.passage.chunks[part.index] : part.kind === "fresh" ? texts.fresh!.chunks[part.index] : undefined;
  const types = chunk?.annotations.map((a) => a.type) ?? [];
  return { kind: "part", part, attempts: [types.length > 0 ? { ...attempt, annotations: types } : attempt] };
}

/** Why an update cannot be applied; the Worker answers 409 with the reason. */
export class DiagnosisConflict extends Error {
  constructor(readonly reason: "completed" | "expired" | "already_done" | "incomplete") {
    super(reason);
    this.name = "DiagnosisConflict";
  }
}

/** The record with the update applied. Pure. Throws DiagnosisConflict. */
export function applyDiagnosisUpdate(record: DiagnosisRecord, update: DiagnosisUpdate, now: Date): DiagnosisRecord {
  if (record.completedAt !== null) throw new DiagnosisConflict("completed");
  if (!isResumable(record, now)) throw new DiagnosisConflict("expired");
  const updatedAt = now.toISOString();
  switch (update.kind) {
    case "part": {
      if (isDone(record, update.part)) throw new DiagnosisConflict("already_done");
      const done = { ...record.done };
      if (update.part.kind === "chunk") done.chunks = [...done.chunks, update.part.index].sort((a, b) => a - b);
      if (update.part.kind === "fresh") done.freshChunks = [...done.freshChunks, update.part.index].sort((a, b) => a - b);
      if (update.part.kind === "words") done.wordGroups = [...done.wordGroups, update.part.index].sort((a, b) => a - b);
      if (update.part.kind === "free-speech") done.freeSpeech = true;
      return { ...record, done, updatedAt };
    }
    case "answers":
      return { ...record, answers: update.answers, updatedAt };
    case "complete":
      if (nextStep(record).kind !== "finish") throw new DiagnosisConflict("incomplete");
      return { ...record, completedAt: updatedAt, updatedAt };
  }
}

export function isDone(record: DiagnosisRecord, part: DiagnosisPart): boolean {
  if (part.kind === "chunk") return record.done.chunks.includes(part.index);
  if (part.kind === "fresh") return record.done.freshChunks.includes(part.index);
  if (part.kind === "words") return record.done.wordGroups.includes(part.index);
  return record.done.freeSpeech;
}

/** Reads a stored diagnosis record; null if it is not one this version understands. */
export function parseDiagnosis(value: unknown): DiagnosisRecord | null {
  try {
    const r = object(value, "diagnosis", ["id", "learnerId", "schemaVersion", "createdAt", "updatedAt", "catalogueVersion", "plan", "done", "answers", "completedAt"], ["freshChecks"]);
    if (r.schemaVersion !== SCHEMA_VERSION) return null;
    const plan = object(r.plan, "plan", ["passageVersion", "chunkCount", "wordListVersion", "wordGroups", "topic"], ["fresh", "keepRecording"]);
    const topic = object(plan.topic, "topic", ["id", "prompt"]);
    const fresh = plan.fresh === undefined || plan.fresh === null ? null : object(plan.fresh, "fresh", ["id", "chunkCount"]);
    const done = object(r.done, "done", ["chunks", "wordGroups", "freeSpeech"], ["freshChunks"]);
    const record: DiagnosisRecord = {
      id: str(r.id),
      learnerId: str(r.learnerId),
      schemaVersion: SCHEMA_VERSION,
      createdAt: date(r.createdAt),
      updatedAt: date(r.updatedAt),
      catalogueVersion: int(r.catalogueVersion),
      plan: {
        passageVersion: int(plan.passageVersion),
        chunkCount: int(plan.chunkCount),
        fresh: fresh && { id: str(fresh.id), chunkCount: int(fresh.chunkCount) },
        keepRecording: slot(plan.keepRecording),
        wordListVersion: int(plan.wordListVersion),
        wordGroups: list(plan.wordGroups).map((g) => list(g).map(str)),
        topic: { id: str(topic.id), prompt: str(topic.prompt) },
      },
      done: {
        chunks: list(done.chunks).map(int),
        freshChunks: done.freshChunks === undefined ? [] : list(done.freshChunks).map(int),
        wordGroups: list(done.wordGroups).map(int),
        freeSpeech: bool(done.freeSpeech),
      },
      freshChecks: r.freshChecks === undefined ? [] : list(r.freshChecks).map(freshCheck),
      answers: r.answers === null ? null : parseAnswers(r.answers),
      completedAt: r.completedAt === null ? null : date(r.completedAt),
    };
    return record;
  } catch {
    return null;
  }
}

/** Reads a stored diagnosis summary; null if malformed. */
export function parseDiagnosisSummary(value: unknown): DiagnosisSummary | null {
  try {
    const r = object(value, "summary", ["id", "createdAt", "completedAt", "passageVersion"], ["recording", "whisper", "answers", "results"]);
    return {
      id: str(r.id),
      createdAt: date(r.createdAt),
      completedAt: r.completedAt === null ? null : date(r.completedAt),
      passageVersion: int(r.passageVersion),
      recording: slot(r.recording),
      whisper: r.whisper === undefined || r.whisper === null ? null : wordErrorCounts(object(r.whisper, "whisper", ["errors", "words"])),
      answers: r.answers === undefined || r.answers === null ? null : parseAnswers(r.answers),
      results: r.results === undefined || r.results === null ? null : parseResults(r.results),
    };
  } catch {
    return null;
  }
}

/** Absent in records written before recordings could be kept. */
function slot(value: unknown): RecordingSlot | null {
  if (value === undefined || value === null) return null;
  if (!(RECORDING_SLOTS as readonly unknown[]).includes(value)) throw new InvalidSubmission("recording", "is not a known slot");
  return value as RecordingSlot;
}

function freshCheck(value: unknown): FreshCheck {
  const r = object(value, "freshCheck", ["index", "transcript", "errors", "words"]);
  return { index: int(r.index), transcript: str(r.transcript), ...wordErrorCounts(r) };
}

function wordErrorCounts(r: Record<string, unknown>): WordErrors {
  return { errors: int(r.errors), words: int(r.words) };
}

function parseResults(value: unknown): DiagnosisResults {
  const r = object(value, "results", ["items", "fresh"]);
  const counts = (v: unknown) => {
    if (typeof v !== "object" || v === null || Array.isArray(v)) throw new InvalidSubmission("results", "is not an object");
    return Object.fromEntries(
      Object.entries(v).map(([code, c]) => {
        const { errors, opportunities } = object(c, code, ["errors", "opportunities"]);
        return [code, { errors: int(errors), opportunities: int(opportunities) }];
      }),
    );
  };
  return { items: counts(r.items), fresh: counts(r.fresh) };
}

function parsePart(value: unknown, plan: DiagnosisPlan): DiagnosisPart {
  const r = object(value, "part", ["kind"], ["index"]);
  if (r.kind === "free-speech" && r.index === undefined) return { kind: "free-speech" };
  const count =
    r.kind === "chunk"
      ? plan.chunkCount
      : r.kind === "fresh"
        ? (plan.fresh?.chunkCount ?? 0)
        : r.kind === "words"
          ? plan.wordGroups.length
          : -1;
  if (count < 0) throw new InvalidSubmission("part.kind", "is not one of chunk, fresh, words, free-speech");
  const index = r.index;
  if (typeof index !== "number" || !Number.isInteger(index) || index < 0 || index >= count) {
    throw new InvalidSubmission("part.index", `is not a part of this diagnosis`);
  }
  return { kind: r.kind as "chunk" | "fresh" | "words", index };
}

function parseAnswers(value: unknown): DiagnosisAnswers {
  const r = object(value, "answers", ["repeatRequests", "confidence"]);
  if (!(REPEAT_REQUESTS as readonly unknown[]).includes(r.repeatRequests)) {
    throw new InvalidSubmission("answers.repeatRequests", `is not one of ${REPEAT_REQUESTS.join(", ")}`);
  }
  const c = r.confidence;
  if (typeof c !== "number" || !Number.isInteger(c) || c < CONFIDENCE_RANGE.min || c > CONFIDENCE_RANGE.max) {
    throw new InvalidSubmission("answers.confidence", "is not a whole number from 1 to 5");
  }
  return { repeatRequests: r.repeatRequests as RepeatRequests, confidence: c };
}

function object(value: unknown, path: string, keys: readonly string[], optional: readonly string[] = []): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new InvalidSubmission(path, "is not an object");
  const allowed = new Set([...keys, ...optional]);
  for (const key of Object.keys(value)) if (!allowed.has(key)) throw new InvalidSubmission(`${path}.${key}`, "is not allowed");
  for (const key of keys) if (!(key in value)) throw new InvalidSubmission(`${path}.${key}`, "is missing");
  return value as Record<string, unknown>;
}

function str(v: unknown): string {
  if (typeof v !== "string" || v.length > SUBMISSION_LIMITS.textLength) throw new InvalidSubmission("value", "is not text");
  return v;
}

function date(v: unknown): string {
  const s = str(v);
  if (Number.isNaN(Date.parse(s))) throw new InvalidSubmission("value", "is not a date");
  return s;
}

function int(v: unknown): number {
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0) throw new InvalidSubmission("value", "is not a count");
  return v;
}

function bool(v: unknown): boolean {
  if (typeof v !== "boolean") throw new InvalidSubmission("value", "is not true or false");
  return v;
}

function list(v: unknown): unknown[] {
  if (!Array.isArray(v)) throw new InvalidSubmission("value", "is not a list");
  return v;
}
