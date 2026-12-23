// The speaking and writing tasks of a Skills Audit: what the app sends, and how
// Claude's judgement by the rubric is read. Claude reads the transcript, so
// pronunciation is never judged by it but taken from Azure's scores.
import type { Attempt } from "./attempt";
import { CEFR_LEVELS, isCefrLevel, levelFromAzure, type CefrLevel } from "./cefr";
import { JUDGED_CRITERIA, SPEAKING_TASKS, WRITING_CRITERIA, type SpeakingTaskKind, type WritingCriterion } from "./content/audit";
import type { Turn } from "./conversation";
import { InvalidSubmission } from "./records";
import type { Pace } from "./speech-pace";
import { learnerWords, parseLines, plainWords, readFields } from "./transcript";

/** A speaking task lasts 3–4 minutes with the partner's lines; the app suggests the first and stops at the second. */
export const SPEAKING_TASK_SECONDS = { min: 180, max: 240 } as const;
/** Fewer words of the Learner's say too little for a level. */
export const MIN_SPEAKING_WORDS = 60;
export const WRITING_LIMITS = { minWords: 60, characters: 4000 } as const;
export const MAX_WRITING_CORRECTIONS = 5;

export type JudgedCriterion = (typeof JUDGED_CRITERIA)[number];

/** One criterion of a rubric, judged by Claude. */
export interface Judgement {
  level: CefrLevel;
  /** In Polish. */
  comment: string;
  /** The Learner's own words that show it. */
  quotes: string[];
}

/** Azure's scores over the whole task, weighted by words. */
export interface SpeechScores {
  pronunciation: number;
  accuracy: number;
  prosody: number | null;
}

/** What was measured while the Learner spoke; judged together with the transcript. */
export interface SpeakingMeasures {
  /** Null with too few words. */
  pace: Pace | null;
  scores: SpeechScores | null;
}

/** Body of `POST /audits/:id/speaking`. */
export interface SpeakingSubmission extends SpeakingMeasures {
  kind: SpeakingTaskKind;
  lines: Turn[];
}

export interface SpeakingResult extends SpeakingSubmission {
  taskId: string;
  at: string;
  criteria: Record<JudgedCriterion, Judgement>;
  /** From Azure's scores: the three scales of Phonological control. Null without scores. */
  pronunciation: { overall: CefrLevel; articulation: CefrLevel; prosody: CefrLevel | null } | null;
  promptVersion: number;
  rubricVersion: number;
  model: string;
}

export interface WritingCorrection {
  wrong: string;
  right: string;
  /** In Polish. */
  why: string;
}

export interface WritingResult {
  taskId: string;
  at: string;
  text: string;
  criteria: Record<WritingCriterion, Judgement>;
  corrections: WritingCorrection[];
  promptVersion: number;
  rubricVersion: number;
  model: string;
}

const countWords = (text: string) => plainWords(text).split(" ").filter(Boolean).length;

/** How many words the Learner said. */
export function saidWords(lines: readonly Turn[]): number {
  return lines.reduce((n, l) => n + (l.speaker === "learner" ? countWords(l.text) : 0), 0);
}

/** Reads `POST /audits/:id/speaking`. Throws InvalidSubmission. */
export function parseSpeakingTask(body: unknown): SpeakingSubmission {
  const o = readFields(body, "body", ["kind", "lines", "pace", "scores"]);
  const kind = SPEAKING_TASKS.find((k) => k === o.kind);
  if (!kind) throw new InvalidSubmission("kind", `must be one of ${SPEAKING_TASKS.join(", ")}`);
  const lines = parseLines(o.lines);
  if (saidWords(lines) < MIN_SPEAKING_WORDS) throw new InvalidSubmission("lines", `hold fewer than ${MIN_SPEAKING_WORDS} words of the learner's`);
  const number = (value: unknown, path: string, max: number): number => {
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > max) throw new InvalidSubmission(path, `must be a number from 0 to ${max}`);
    return value;
  };
  const numbers = <K extends string>(value: unknown, path: string, keys: readonly K[], max: number): Record<K, number> => {
    const fields = readFields(value, path, keys);
    return Object.fromEntries(keys.map((k) => [k, number(fields[k], `${path}.${k}`, max)])) as Record<K, number>;
  };
  const pace = o.pace === null ? null : numbers(o.pace, "pace", ["words", "seconds", "wordsPerMinute", "pauses", "pauseSeconds"], 10_000);
  let scores: SpeechScores | null = null;
  if (o.scores !== null) {
    const { prosody, ...rest } = readFields(o.scores, "scores", ["pronunciation", "accuracy", "prosody"]);
    scores = { ...numbers(rest, "scores", ["pronunciation", "accuracy"], 100), prosody: prosody === null ? null : number(prosody, "scores.prosody", 100) };
  }
  return { kind, lines, pace, scores };
}

/** Azure's scores over a whole task from its Attempts, each weighted by its words; null when nothing was scored. */
export function speechScores(attempts: readonly Attempt[]): SpeechScores | null {
  const mean = (of: (a: Attempt) => number | null): number | null => {
    const known = attempts.filter((a) => a.words.length > 0 && of(a) !== null);
    const words = known.reduce((n, a) => n + a.words.length, 0);
    return words === 0 ? null : Math.round((10 * known.reduce((sum, a) => sum + of(a)! * a.words.length, 0)) / words) / 10;
  };
  const [pronunciation, accuracy] = [mean((a) => a.scores.pronunciation), mean((a) => a.scores.accuracy)];
  return pronunciation === null || accuracy === null ? null : { pronunciation, accuracy, prosody: mean((a) => a.scores.prosody) };
}

export function pronunciationLevels(scores: SpeechScores | null): SpeakingResult["pronunciation"] {
  return scores && {
    overall: levelFromAzure(scores.pronunciation),
    articulation: levelFromAzure(scores.accuracy),
    prosody: scores.prosody === null ? null : levelFromAzure(scores.prosody),
  };
}

/** Reads `POST /audits/:id/writing`: `{ text }`. Throws InvalidSubmission. */
export function parseWritingTask(body: unknown): string {
  const { text } = readFields(body, "body", ["text"]);
  if (typeof text !== "string" || text.length > WRITING_LIMITS.characters) throw new InvalidSubmission("text", `must be text of at most ${WRITING_LIMITS.characters} characters`);
  if (countWords(text) < WRITING_LIMITS.minWords) throw new InvalidSubmission("text", `has fewer than ${WRITING_LIMITS.minWords} words`);
  return text.trim();
}

// ---- Claude's judgement ----

const TEXT = { type: "string" };
const object = (properties: Record<string, unknown>) => ({ type: "object", additionalProperties: false, required: Object.keys(properties), properties });
/** The quotes come first, so that the level follows from them. */
const judgement = object({ quotes: { type: "array", items: TEXT }, comment: TEXT, level: { type: "string", enum: [...CEFR_LEVELS] } });
const judgements = (criteria: readonly string[]) => Object.fromEntries(criteria.map((c) => [c, judgement]));

export function speakingScoreSchema(): Record<string, unknown> {
  return object(judgements(JUDGED_CRITERIA));
}

export function writingScoreSchema(): Record<string, unknown> {
  return object({ ...judgements(WRITING_CRITERIA), corrections: { type: "array", items: object({ wrong: TEXT, right: TEXT, why: TEXT }) } });
}

const MAX_COMMENT = 600;
const MAX_QUOTES = 3;

/** One judgement for each criterion; quotes that are not in the text are dropped. Null if one is missing. */
function readJudgements<C extends string>(value: unknown, criteria: readonly C[], said: string): Record<C, Judgement> | null {
  if (!isRecord(value)) return null;
  const out: Partial<Record<C, Judgement>> = {};
  for (const c of criteria) {
    const j = value[c];
    if (!isRecord(j) || !isCefrLevel(j.level) || !isText(j.comment, MAX_COMMENT) || !Array.isArray(j.quotes)) return null;
    out[c] = { level: j.level, comment: j.comment.trim(), quotes: j.quotes.filter((q): q is string => isText(q, MAX_COMMENT) && isQuote(q, said)).slice(0, MAX_QUOTES) };
  }
  return out as Record<C, Judgement>;
}

const isQuote = (quote: string, said: string) => plainWords(quote).trim() !== "" && said.includes(plainWords(quote));

export function readSpeakingScore(value: unknown, lines: readonly Turn[]): SpeakingResult["criteria"] | null {
  return readJudgements(value, JUDGED_CRITERIA, learnerWords(lines));
}

export function readWritingScore(value: unknown, text: string): Pick<WritingResult, "criteria" | "corrections"> | null {
  const said = plainWords(text);
  const criteria = readJudgements(value, WRITING_CRITERIA, said);
  const list = isRecord(value) ? value.corrections : null;
  if (!criteria || !Array.isArray(list)) return null;
  const corrections = list
    .filter((c): c is WritingCorrection => isRecord(c) && isText(c.wrong, MAX_COMMENT) && isText(c.right, MAX_COMMENT) && isText(c.why, MAX_COMMENT) && isQuote(c.wrong, said) && c.wrong.trim() !== c.right.trim())
    .slice(0, MAX_WRITING_CORRECTIONS);
  return { criteria, corrections };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const isText = (value: unknown, max: number): value is string => typeof value === "string" && value.trim() !== "" && value.length <= max;
