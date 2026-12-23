// The Comprehension Check: three short questions about what was just read.
// Each can be answered by choice, which is marked here, or in the Learner's own
// words (typed or said), which Claude marks.
import { InvalidSubmission } from "./records";
import { parseRecordId, readFields } from "./transcript";

export const CHECK_QUESTIONS = 3;
export const CHECK_OPTIONS = 4;
/** Reading time after which a check is offered inside a long chapter. */
export const CHECK_AFTER_SECONDS = 20 * 60;
/** The text a check is about, at most: the end of what was read counts most. */
export const MAX_CHECK_TEXT = 40_000;
/** Less than this is not worth questions. */
export const MIN_CHECK_WORDS = 120;
export const MAX_CHECK_ANSWER = 800;
/** Longest spoken answer. */
export const CHECK_ANSWER_SECONDS = 40;
const MAX_LINE = 400;

export interface ReadingQuestion {
  question: string;
  options: string[];
  /** Index of the right option. */
  right: number;
}

/** Body of the answer to `POST /reading/questions`. */
export interface QuestionsResponse {
  questions: ReadingQuestion[];
}

/** Reads `POST /reading/questions`: `{ text }`. Throws InvalidSubmission. */
export function parseQuestionsRequest(body: unknown): string {
  const { text } = readFields(body, "body", ["text"]);
  if (typeof text !== "string" || text.trim() === "" || text.length > MAX_CHECK_TEXT) throw new InvalidSubmission("text", `must be text of at most ${MAX_CHECK_TEXT} characters`);
  return text;
}

/** The part of a chapter to ask about: from where the last check ended to where the Learner is, its end when it is too long. */
export function textForCheck(paragraphs: readonly string[], from: number, to: number): string {
  let text = "";
  for (let i = to; i >= from; i--) {
    const longer = text ? `${paragraphs[i]}\n\n${text}` : (paragraphs[i] ?? "");
    if (longer.length > MAX_CHECK_TEXT) return text || longer.slice(-MAX_CHECK_TEXT);
    text = longer;
  }
  return text;
}

export function questionsSchema(): Record<string, unknown> {
  const text = { type: "string" };
  const question = {
    type: "object",
    additionalProperties: false,
    required: ["question", "right", "wrong"],
    properties: { question: text, right: text, wrong: { type: "array", items: text } },
  };
  return { type: "object", additionalProperties: false, required: ["questions"], properties: { questions: { type: "array", items: question } } };
}

/** Claude's questions, the options of each in random order; null unless there are three usable ones. */
export function readQuestions(value: unknown, random: () => number): ReadingQuestion[] | null {
  const list = typeof value === "object" && value !== null ? (value as { questions?: unknown }).questions : null;
  if (!Array.isArray(list)) return null;
  const isLine = (v: unknown): v is string => typeof v === "string" && v.trim() !== "" && v.length <= MAX_LINE;
  const questions = list.flatMap((raw: unknown): ReadingQuestion[] => {
    if (typeof raw !== "object" || raw === null) return [];
    const { question, right, wrong } = raw as Record<string, unknown>;
    if (!isLine(question) || !isLine(right) || !Array.isArray(wrong) || !wrong.every(isLine)) return [];
    const options = [right, ...wrong.slice(0, CHECK_OPTIONS - 1)].map((o) => o.trim());
    if (options.length !== CHECK_OPTIONS || new Set(options.map((o) => o.toLowerCase())).size !== CHECK_OPTIONS) return [];
    const mixed = options.map((option) => ({ option, order: random() })).sort((a, b) => a.order - b.order).map(({ option }) => option);
    return [{ question: question.trim(), options: mixed, right: mixed.indexOf(options[0]!) }];
  });
  return questions.length >= CHECK_QUESTIONS ? questions.slice(0, CHECK_QUESTIONS) : null;
}

/** A chosen option, or an answer in the Learner's own words. */
export type ReadingAnswer = { kind: "choice"; option: number } | { kind: "text"; text: string; spoken: boolean };

/** The body of `POST /reading/checks`. */
export interface CheckAnswers {
  /** Chosen by the app; a check sent again is counted once. */
  id: string;
  book: string;
  chapter: number;
  answers: { question: ReadingQuestion; answer: ReadingAnswer }[];
}

export interface AnswerResult {
  correct: boolean;
  /** In Polish, from Claude; empty for a chosen option. */
  feedback: string;
}

/** Reads `POST /reading/checks`. Throws InvalidSubmission. */
export function parseCheckAnswers(body: unknown): CheckAnswers {
  const o = readFields(body, "body", ["id", "book", "chapter", "answers"]);
  if (typeof o.book !== "string" || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(o.book)) throw new InvalidSubmission("book", "is not a book id");
  if (!Number.isInteger(o.chapter) || (o.chapter as number) < 0 || (o.chapter as number) > 2000) throw new InvalidSubmission("chapter", "is not a chapter");
  if (!Array.isArray(o.answers) || o.answers.length !== CHECK_QUESTIONS) throw new InvalidSubmission("answers", `must be ${CHECK_QUESTIONS} answers`);
  const answers = o.answers.map((raw: unknown, i) => {
    const a = readFields(raw, `answers[${i}]`, ["question", "answer"]);
    return { question: questionOf(a.question, `answers[${i}].question`), answer: answerOf(a.answer, `answers[${i}].answer`) };
  });
  return { id: parseRecordId(o.id), book: o.book, chapter: o.chapter as number, answers };
}

function questionOf(value: unknown, path: string): ReadingQuestion {
  const { question, options, right } = readFields(value, path, ["question", "options", "right"]);
  const isLine = (v: unknown) => typeof v === "string" && v !== "" && v.length <= MAX_LINE;
  if (!isLine(question) || !Array.isArray(options) || options.length !== CHECK_OPTIONS || !options.every(isLine) || !isOption(right)) throw new InvalidSubmission(path, "is not a question");
  return { question: question as string, options: options as string[], right: right as number };
}

const isOption = (value: unknown) => Number.isInteger(value) && (value as number) >= 0 && (value as number) < CHECK_OPTIONS;

function answerOf(value: unknown, path: string): ReadingAnswer {
  const { kind, option, text, spoken } = readFields(value, path, ["kind", "option", "text", "spoken"]);
  if (kind === "choice" && isOption(option)) return { kind, option: option as number };
  if (kind === "text" && typeof text === "string" && text.trim() !== "" && text.length <= MAX_CHECK_ANSWER && typeof spoken === "boolean") return { kind, text: text.trim(), spoken };
  throw new InvalidSubmission(path, "is not an answer");
}

/** The answers Claude has to mark, with their place in the check. */
export function openAnswers({ answers }: Pick<CheckAnswers, "answers">): { index: number; question: ReadingQuestion; text: string; spoken: boolean }[] {
  return answers.flatMap(({ question, answer }, index) => (answer.kind === "text" ? [{ index, question, text: answer.text, spoken: answer.spoken }] : []));
}

export function marksSchema(): Record<string, unknown> {
  const mark = {
    type: "object",
    additionalProperties: false,
    required: ["number", "correct", "feedback"],
    properties: { number: { type: "integer" }, correct: { type: "boolean" }, feedback: { type: "string" } },
  };
  return { type: "object", additionalProperties: false, required: ["marks"], properties: { marks: { type: "array", items: mark } } };
}

/**
 * How each answer went: a chosen option by the right one, the others by
 * Claude's marks (`number` counts from 1). Null when Claude left one out.
 */
export function checkResults(check: Pick<CheckAnswers, "answers">, marks: unknown): AnswerResult[] | null {
  const list = typeof marks === "object" && marks !== null ? (marks as { marks?: unknown }).marks : null;
  const marked = (Array.isArray(list) ? list : []) as { number?: unknown; correct?: unknown; feedback?: unknown }[];
  const results = check.answers.map(({ question, answer }, i): AnswerResult | null => {
    if (answer.kind === "choice") return { correct: answer.option === question.right, feedback: "" };
    const mark = marked.find((m) => m?.number === i + 1);
    if (!mark || typeof mark.correct !== "boolean" || typeof mark.feedback !== "string") return null;
    return { correct: mark.correct, feedback: mark.feedback.trim().slice(0, 500) };
  });
  return results.every((r) => r !== null) ? results : null;
}
