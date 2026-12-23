// The Learner's grammar: the Grammar Check scored from closed answers, errors
// Claude finds in what the Learner said or wrote, and the Grammar Profile
// computed from both.
import { PRIORITY_WEIGHT, type Priority } from "./content/catalogue";
import type { GrammarArea, GrammarCatalogue } from "./content/grammar";
import { filledSentence, type CheckQuestion, type GrammarCheck } from "./content/grammar-check";
import type { GrammarTargetView } from "./grammar-practice";
import { CONVERSATION_LIMITS, type Turn } from "./conversation";
import { errorFrequency, profileWindow } from "./error-profile";
import { dayOf, InvalidSubmission } from "./records";
import { SCHEMA_VERSION } from "./session";

/** Opportunities needed before a grammar item's frequency is trusted. */
export const MIN_GRAMMAR_OPPORTUNITIES = 5;
/** Errors shown per item: the latest ones. */
export const MAX_GRAMMAR_EXAMPLES = 3;

/** One error: the Learner's sentence and the corrected one. */
export interface GrammarMistake {
  sentence: string;
  corrected: string;
}

/** By Grammar Catalogue code; items with no opportunity are left out. */
export type GrammarCounts = Record<string, { errors: number; opportunities: number; examples: GrammarMistake[] }>;

/** What Claude can analyse: free speech, or a written answer. */
export const GRAMMAR_TEXT_SOURCES = ["diagnosis", "conversation", "practice", "writing"] as const;
export type GrammarTextSource = (typeof GRAMMAR_TEXT_SOURCES)[number];

/** One Grammar Check or one analysed text: append-only, never changed after it is written. */
export interface GrammarRecord {
  id: string;
  learnerId: string;
  schemaVersion: typeof SCHEMA_VERSION;
  createdAt: string;
  source: "check" | GrammarTextSource;
  catalogueVersion: number;
  /** Of the Grammar Check. */
  checkVersion?: number;
  /** Of the analysis. */
  promptVersion?: number;
  model?: string;
  /** With every error found, not only the latest. */
  items: GrammarCounts;
}

/** Derived from the GrammarRecords, so it can always be rebuilt from them. */
export interface LearnerGrammar {
  learnerId: string;
  schemaVersion: typeof SCHEMA_VERSION;
  /** By UTC day, `YYYY-MM-DD`. */
  days: Record<string, GrammarCounts>;
  /** When the Learner last took the Grammar Check; null before the first one. */
  checkedAt: string | null;
}

export interface GrammarProfileEntry {
  code: string;
  title: string;
  area: GrammarArea;
  priority: Priority;
  errors: number;
  opportunities: number;
  /** errors / opportunities; null while there is not enough data. */
  frequency: number | null;
  /** Priority weight × frequency, the order of the profile; null while there is not enough data. */
  weight: number | null;
  /** The latest errors, latest last. */
  examples: GrammarMistake[];
}

export interface GrammarProfile {
  /** First and last UTC day of the window, `YYYY-MM-DD`. */
  from: string;
  to: string;
  checkedAt: string | null;
  /** Every catalogue item: measured ones by weight, then those without enough data, in catalogue order. */
  entries: GrammarProfileEntry[];
}

/** Body of `GET /grammar`, and of the answer to a Grammar Check. */
export interface GrammarResponse {
  profile: GrammarProfile;
  targets: GrammarTargetView[];
}

/** Body of `POST /grammar/analyse`. */
export interface GrammarAnalysisResponse {
  analysis: GrammarRecord;
}

// ---- The Grammar Check ----

export interface CheckAnswer {
  /** The question's id. */
  question: string;
  /** Empty when the Learner was not sure. */
  answer: string;
}

/** Items the check looks into closely: more would take much longer than 5 minutes. */
const MAX_FOLLOWED_UP = 5;

/** Longer than any answer in the check. */
const MAX_ANSWER_LENGTH = 100;

/** Case, spaces, a final punctuation mark and the quotes of phone keyboards do not matter. */
const plainAnswer = (s: string) => s.replace(/[’‘`´]/g, "'").replace(/\s+/g, " ").trim().replace(/[.!?]$/, "").toLowerCase();

export function isCorrect(question: Pick<CheckQuestion, "answer" | "accept">, answer: string): boolean {
  return [question.answer, ...(question.accept ?? [])].some((right) => plainAnswer(right) === plainAnswer(answer));
}

/**
 * The questions still to ask, the next one first; empty when the check is
 * finished. Every item gets one question, those of medium priority and up two;
 * the most important items with a wrong answer (up to 5) get all of their
 * questions, so their frequency can be told at once.
 */
export function checkQuestions(check: GrammarCheck, catalogue: GrammarCatalogue, answers: readonly CheckAnswer[]): CheckQuestion[] {
  const given = new Map(answers.map((a) => [a.question, a.answer]));
  const wrong = check.items.filter((i) => i.questions.some((q) => given.has(q.id) && !isCorrect(q, given.get(q.id)!)));
  const followedUp = new Set(wrong.slice(0, MAX_FOLLOWED_UP).map((i) => i.code));
  const planned = check.items.map(({ code, questions }) => {
    const priority = catalogue.items.find((i) => i.code === code)!.priority;
    return followedUp.has(code) ? questions : questions.slice(0, PRIORITY_WEIGHT[priority] >= PRIORITY_WEIGHT.medium ? 2 : 1);
  });
  const rounds = Math.max(...planned.map((q) => q.length));
  return Array.from({ length: rounds }, (_, i) => planned.flatMap((q) => q[i] ?? [])).flat().filter((q) => !given.has(q.id));
}

/** The closed answers as errors and opportunities. */
export function scoreGrammarCheck(check: GrammarCheck, answers: readonly CheckAnswer[]): GrammarCounts {
  const questions = new Map(check.items.flatMap((i) => i.questions).map((q) => [q.id, q]));
  const counts: GrammarCounts = {};
  for (const { question: id, answer } of answers) {
    const question = questions.get(id)!;
    const into = countsOf(counts, question.code);
    into.opportunities++;
    if (isCorrect(question, answer)) continue;
    into.errors++;
    into.examples.push({ sentence: filledSentence(question, answer), corrected: filledSentence(question, question.answer) });
  }
  return counts;
}

/** Reads the body of `POST /grammar/check`: `{ id, answers }`, with every question the check asks. Throws InvalidSubmission. */
export function parseGrammarCheck(body: unknown, check: GrammarCheck, catalogue: GrammarCatalogue): { id: string; answers: CheckAnswer[] } {
  const o = fields(body, "body", ["id", "answers"]);
  if (!Array.isArray(o.answers)) throw new InvalidSubmission("answers", "is not a list");
  const known = new Set(check.items.flatMap((i) => i.questions.map((q) => q.id)));
  const answers = o.answers.map((value, i): CheckAnswer => {
    const { question, answer } = fields(value, `answers[${i}]`, ["question", "answer"]);
    if (typeof question !== "string" || !known.delete(question)) throw new InvalidSubmission(`answers[${i}].question`, "is not a question, or is answered twice");
    if (typeof answer !== "string" || answer.length > MAX_ANSWER_LENGTH) throw new InvalidSubmission(`answers[${i}].answer`, `must be text of at most ${MAX_ANSWER_LENGTH} characters`);
    return { question, answer };
  });
  if (checkQuestions(check, catalogue, answers).length > 0) throw new InvalidSubmission("answers", "leave questions unanswered");
  return { id: recordId(o.id), answers };
}

// ---- Claude's analysis of a text ----

export interface GrammarTextRequest {
  /** Chosen by the app, so a text sent again is analysed and counted once. */
  id: string;
  source: GrammarTextSource;
  /** What the Learner said or wrote, with the other side's lines as context. */
  lines: Turn[];
}

/** Reads the body of `POST /grammar/analyse`. Throws InvalidSubmission. */
export function parseGrammarText(body: unknown): GrammarTextRequest {
  const o = fields(body, "body", ["id", "source", "lines"]);
  if (!(GRAMMAR_TEXT_SOURCES as readonly unknown[]).includes(o.source)) throw new InvalidSubmission("source", `must be one of ${GRAMMAR_TEXT_SOURCES.join(", ")}`);
  if (!Array.isArray(o.lines) || o.lines.length > CONVERSATION_LIMITS.utterances * 2 + 1) throw new InvalidSubmission("lines", "is not a list, or is too long");
  const lines = o.lines.map((value, i): Turn => {
    const { speaker, text } = fields(value, `lines[${i}]`, ["speaker", "text"]);
    if (speaker !== "partner" && speaker !== "learner") throw new InvalidSubmission(`lines[${i}].speaker`, "must be partner or learner");
    if (typeof text !== "string" || text.trim() === "" || text.length > CONVERSATION_LIMITS.learnerText) {
      throw new InvalidSubmission(`lines[${i}].text`, `must be text of at most ${CONVERSATION_LIMITS.learnerText} characters`);
    }
    return { speaker, text };
  });
  if (!lines.some((l) => l.speaker === "learner")) throw new InvalidSubmission("lines", "hold nothing the learner said");
  return { id: recordId(o.id), source: o.source as GrammarTextSource, lines };
}

/** The JSON schema of the analysis. */
export function grammarAnalysisSchema(catalogue: GrammarCatalogue): Record<string, unknown> {
  const object = (properties: Record<string, unknown>) => ({ type: "object", additionalProperties: false, required: Object.keys(properties), properties });
  const text = { type: "string" };
  return object({
    items: {
      type: "array",
      items: object({
        code: { type: "string", enum: catalogue.items.map((i) => i.code) },
        errors: { type: "array", items: object({ words: text, sentence: text, corrected: text }) },
        correct: { type: "array", items: text },
      }),
    },
  });
}

/**
 * Claude's analysis as errors and opportunities; null if it does not follow the
 * schema. Every place it marks must quote the Learner's own words: an invented
 * quote is dropped, and words count for an item no more often than they were said.
 */
export function readGrammarAnalysis(value: unknown, lines: readonly Turn[], catalogue: GrammarCatalogue): GrammarCounts | null {
  const list = isRecord(value) ? value.items : undefined;
  if (!Array.isArray(list)) return null;
  // One text, searched as few times as possible: a long conversation holds hundreds of places. A quote never spans two lines.
  const said = lines.filter((l) => l.speaker === "learner").map((l) => words(l.text)).join("\n");
  const codes = new Set(catalogue.items.map((i) => i.code));
  const counts: GrammarCounts = {};
  /** Where to look for the next place with the same words, by item. */
  const nextFrom = new Map<string, number>();
  /** Takes one place where these words were said, for this item; false when none is left. */
  const take = (code: string, quote: string): boolean => {
    const key = `${code}${quote}`;
    const at = quote.trim() === "" ? -1 : said.indexOf(quote, nextFrom.get(key) ?? 0);
    // The space that ends one place can start the next.
    nextFrom.set(key, at < 0 ? said.length : at + quote.length - 1);
    return at >= 0;
  };
  const readable = list.every((i) => isRecord(i) && typeof i.code === "string" && Array.isArray(i.errors) && Array.isArray(i.correct));
  if (!readable) return null;
  const items = (list as { code: string; errors: unknown[]; correct: unknown[] }[]).filter((i) => codes.has(i.code));
  // Errors first: words marked both ways are an error.
  for (const { code, errors } of items) {
    for (const error of errors) {
      if (!isRecord(error)) return null;
      const { words: wrong, sentence, corrected } = error;
      if (typeof wrong !== "string" || typeof sentence !== "string" || typeof corrected !== "string") return null;
      const quoted = words(sentence);
      const isMistake =
        said.includes(quoted) &&
        quoted.includes(words(wrong)) &&
        // A change of punctuation or capitals alone is no grammar error: speech has none.
        words(corrected).trim() !== "" &&
        words(corrected) !== quoted &&
        corrected.length <= 2 * sentence.length + 100;
      if (!isMistake || !take(code, words(wrong))) continue;
      const into = countsOf(counts, code);
      into.errors++;
      into.opportunities++;
      into.examples.push({ sentence: sentence.trim(), corrected: corrected.trim() });
    }
  }
  for (const { code, correct } of items) {
    for (const quote of correct) {
      if (typeof quote !== "string") return null;
      if (take(code, words(quote))) countsOf(counts, code).opportunities++;
    }
  }
  return counts;
}

/** Only the words, lower case, one space around each, so a quote can be found whatever its punctuation. */
export const words = (text: string) => ` ${text.replace(/[’‘`´]/g, "'").toLowerCase().replace(/[^\p{L}\p{N}']+/gu, " ").trim()} `;

// ---- The derived document and the Grammar Profile ----

export function emptyGrammar(learnerId: string): LearnerGrammar {
  return { learnerId, schemaVersion: SCHEMA_VERSION, days: {}, checkedAt: null };
}

/**
 * The document with one day counted again from all of its records, so none
 * counts twice. Days that have left the profile's window keep only their
 * numbers: the document stays small, and the sentences are in the records. Pure.
 */
export function withGrammarDay(grammar: LearnerGrammar, day: string, records: readonly GrammarRecord[]): LearnerGrammar {
  const sorted = [...records].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const checkedAt = sorted.filter((r) => r.source === "check").reduce<string | null>((last, r) => (last && last > r.createdAt ? last : r.createdAt), grammar.checkedAt);
  const { from } = profileWindow(new Date(day));
  const numbers = (counts: GrammarCounts): GrammarCounts => Object.fromEntries(Object.entries(counts).map(([code, c]) => [code, { ...c, examples: [] }]));
  const days = Object.fromEntries(Object.entries(grammar.days).map(([d, counts]) => [d, d < from ? numbers(counts) : counts]));
  return { ...grammar, days: { ...days, [day]: addCounts(sorted.map((r) => r.items)) }, checkedAt };
}

/** The document rebuilt from every record. */
export function deriveGrammar(learnerId: string, records: readonly GrammarRecord[]): LearnerGrammar {
  const byDay = new Map<string, GrammarRecord[]>();
  for (const record of records) {
    const day = dayOf(record.createdAt);
    byDay.set(day, [...(byDay.get(day) ?? []), record]);
  }
  return [...byDay].sort(([a], [b]) => a.localeCompare(b)).reduce((g, [day, list]) => withGrammarDay(g, day, list), emptyGrammar(learnerId));
}

/**
 * The Grammar Profile at `now`: every catalogue item's errors and opportunities
 * over the last 4 weeks, ordered by priority × frequency. An item enters the
 * order only after MIN_GRAMMAR_OPPORTUNITIES.
 */
export function grammarProfile(catalogue: GrammarCatalogue, grammar: LearnerGrammar, now: Date): GrammarProfile {
  const { from, to } = profileWindow(now);
  const days = Object.keys(grammar.days).filter((day) => day >= from && day <= to).sort();
  const totals = addCounts(days.map((day) => grammar.days[day]!));
  const entries = catalogue.items.map(({ code, title, area, priority }): GrammarProfileEntry => {
    const counts = totals[code] ?? { errors: 0, opportunities: 0, examples: [] };
    const frequency = errorFrequency(counts, MIN_GRAMMAR_OPPORTUNITIES);
    return { code, title, area, priority, ...counts, frequency, weight: frequency === null ? null : PRIORITY_WEIGHT[priority] * frequency };
  });
  // Stable: equal ones keep their catalogue order.
  entries.sort((a, b) => (b.weight ?? -1) - (a.weight ?? -1));
  return { from, to, checkedAt: grammar.checkedAt, entries };
}

function addCounts(list: readonly GrammarCounts[]): GrammarCounts {
  const sum: GrammarCounts = {};
  for (const counts of list) {
    for (const [code, c] of Object.entries(counts)) {
      const into = countsOf(sum, code);
      into.errors += c.errors;
      into.opportunities += c.opportunities;
      into.examples = [...into.examples, ...c.examples].slice(-MAX_GRAMMAR_EXAMPLES);
    }
  }
  return sum;
}

function countsOf(counts: GrammarCounts, code: string): GrammarCounts[string] {
  return (counts[code] ??= { errors: 0, opportunities: 0, examples: [] });
}

/** Reads a stored record; null if it is not one. */
export function parseGrammarRecord(value: unknown): GrammarRecord | null {
  if (!isStored(value) || typeof value.id !== "string" || !isDate(value.createdAt) || !isCounts(value.items)) return null;
  return value.source === "check" || (GRAMMAR_TEXT_SOURCES as readonly unknown[]).includes(value.source) ? (value as unknown as GrammarRecord) : null;
}

/** Reads the stored document; null if it is not one, so the caller rebuilds it. */
export function parseGrammar(value: unknown): LearnerGrammar | null {
  if (!isStored(value) || !isRecord(value.days) || !(value.checkedAt === null || isDate(value.checkedAt))) return null;
  return Object.entries(value.days).every(([day, counts]) => /^\d{4}-\d{2}-\d{2}$/.test(day) && isCounts(counts)) ? (value as unknown as LearnerGrammar) : null;
}

function isStored(value: unknown): value is Record<string, unknown> {
  return isRecord(value) && value.schemaVersion === SCHEMA_VERSION && typeof value.learnerId === "string";
}

function isCounts(value: unknown): value is GrammarCounts {
  const count = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0;
  return (
    isRecord(value) &&
    Object.values(value).every(
      (c) =>
        isRecord(c) &&
        count(c.errors) &&
        count(c.opportunities) &&
        c.errors <= c.opportunities &&
        Array.isArray(c.examples) &&
        c.examples.every((e) => isRecord(e) && typeof e.sentence === "string" && typeof e.corrected === "string"),
    )
  );
}

export function isDate(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

export function recordId(value: unknown): string {
  if (typeof value !== "string" || !/^[a-z0-9][a-z0-9-]{7,63}$/.test(value)) throw new InvalidSubmission("id", "must be 8–64 lowercase letters, digits or dashes");
  return value;
}

export function fields(value: unknown, path: string, known: readonly string[]): Record<string, unknown> {
  if (!isRecord(value)) throw new InvalidSubmission(path, "must be an object");
  for (const key of Object.keys(value)) if (!known.includes(key)) throw new InvalidSubmission(`${path}.${key}`, "is not a known field");
  return value;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
