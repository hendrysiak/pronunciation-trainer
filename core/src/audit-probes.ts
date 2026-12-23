// The adaptive probes of a Skills Audit: sets of closed questions at one level,
// written by Claude and checked here, and how the answers move the level.
import { nextProbeLevel, type ProbeLevel, type ProbeSet } from "./cefr";
import type { ProbeSkill } from "./content/audit";
import { GAP, type GrammarCatalogue } from "./content/grammar";
import { filledSentence } from "./content/grammar-check";
import type { GrammarCounts } from "./grammar";
import { plainWords } from "./transcript";

/**
 * How many sets a probe has at most, questions in a set, and how few are enough
 * when some were unusable. Two probes fit in 8–10 minutes each: a text takes
 * about 3 minutes with its questions, a set of gaps about 2.
 */
export const PROBE_SIZE: Readonly<Record<ProbeSkill, { sets: number; items: number; enough: number }>> = {
  listening: { sets: 3, items: 4, enough: 3 },
  reading: { sets: 3, items: 4, enough: 3 },
  grammar: { sets: 4, items: 6, enough: 4 },
  vocabulary: { sets: 4, items: 6, enough: 4 },
};
export const PROBE_OPTIONS = 4;

/** The code of a question about grammar outside the Grammar Catalogue. */
const OTHER = "other";

export const hasText = (skill: ProbeSkill): boolean => skill === "listening" || skill === "reading";

export interface ProbeItem {
  question: string;
  options: string[];
  /** The place of the right option. */
  answer: number;
  /** In Polish: why it is right. */
  why: string;
  /** The place in the text that shows it; questions about a text only. */
  evidence?: string;
  /** Grammar Catalogue code; grammar only, when one fits. */
  code?: string;
}

export interface ProbeStage {
  level: ProbeLevel;
  /** Null without a text. */
  title: string | null;
  text: string | null;
  items: ProbeItem[];
  /** Option numbers, null for "I don't know"; null until the set is answered. */
  answers: (number | null)[] | null;
  promptVersion: number;
  model: string;
  askedAt: string;
  answeredAt: string | null;
}

/** A set as the app gets it: the keys come only after the answers. */
export type StageView = Omit<ProbeStage, "items" | "promptVersion" | "model"> & { items: (Pick<ProbeItem, "question" | "options"> & Partial<ProbeItem>)[] };

export function stageView({ promptVersion: _, model: __, ...stage }: ProbeStage): StageView {
  return stage.answers ? stage : { ...stage, items: stage.items.map(({ question, options }) => ({ question, options })) };
}

/** The answered sets as results. */
export function probeSets(stages: readonly ProbeStage[]): ProbeSet[] {
  return stages.flatMap(({ level, items, answers }) => (answers ? [{ level, right: items.filter((item, i) => answers[i] === item.answer).length, total: items.length }] : []));
}

/** The level of the next set; null when the probe is finished. */
export function nextStageLevel(skill: ProbeSkill, stages: readonly ProbeStage[]): ProbeLevel | null {
  return nextProbeLevel(probeSets(stages), PROBE_SIZE[skill].sets);
}

/** What Claude wrote for one set, before it is stored. */
export interface ProbeDraft {
  title: string | null;
  text: string | null;
  items: ProbeItem[];
}

export function probeItemsSchema(skill: ProbeSkill, catalogue: GrammarCatalogue): Record<string, unknown> {
  const text = { type: "string" };
  const object = (properties: Record<string, unknown>) => ({ type: "object", additionalProperties: false, required: Object.keys(properties), properties });
  const item = object({
    ...(skill === "grammar" ? { code: { type: "string", enum: [...catalogue.items.map((i) => i.code), OTHER] } } : {}),
    question: text,
    options: { type: "array", items: text },
    answer: text,
    ...(hasText(skill) ? { evidence: text } : {}),
    why: text,
  });
  const items = { type: "array", items: item };
  return hasText(skill) ? object({ title: text, text, items }) : object({ items });
}

const LIMITS = { title: 120, text: 3000, question: 300, option: 160, why: 500 } as const;

/**
 * Claude's set without the questions that cannot be used: options that are not
 * four different ones, a key that is not among them, no gap, or proof that is
 * not in the text. Options are sorted, so their place says nothing. Null when
 * the answer does not follow the schema or the text cannot be used.
 */
export function readProbeDraft(value: unknown, skill: ProbeSkill, catalogue: GrammarCatalogue): ProbeDraft | null {
  if (!isRecord(value) || !Array.isArray(value.items)) return null;
  const withText = hasText(skill);
  const { title, text } = value;
  if (withText && !(isText(title, LIMITS.title) && isText(text, LIMITS.text))) return null;
  const words = withText ? plainWords(text as string) : "";
  const codes = new Set(catalogue.items.map((i) => i.code));
  const seen = new Set<string>();
  const items = value.items.flatMap((raw: unknown): ProbeItem[] => {
    if (!isRecord(raw)) return [];
    const { question, options, answer, why, evidence, code } = raw;
    if (!isText(question, LIMITS.question) || !isText(why, LIMITS.why) || !Array.isArray(options) || !options.every((o) => isText(o, LIMITS.option))) return [];
    const sorted = (options as string[]).map((o) => o.trim()).sort();
    const place = typeof answer === "string" ? sorted.indexOf(answer.trim()) : -1;
    if (sorted.length !== PROBE_OPTIONS || new Set(sorted.map((o) => o.toLowerCase())).size !== PROBE_OPTIONS || place < 0) return [];
    const key = plainWords(question);
    if (seen.has(key)) return [];
    if (withText ? !(isText(evidence, LIMITS.text) && plainWords(evidence).trim() !== "" && words.includes(plainWords(evidence))) : question.split(GAP).length !== 2) return [];
    seen.add(key);
    return [{
      question: question.trim(),
      options: sorted,
      answer: place,
      why: why.trim(),
      ...(withText ? { evidence: (evidence as string).trim() } : {}),
      ...(skill === "grammar" && typeof code === "string" && codes.has(code) ? { code } : {}),
    }];
  });
  return { title: withText ? (title as string).trim() : null, text: withText ? (text as string).trim() : null, items };
}

/** The schema of the second look: every option that is right, question by question. */
export function probeCheckSchema(): Record<string, unknown> {
  const options = { type: "array", items: { type: "integer" } };
  const item = { type: "object", additionalProperties: false, required: ["question", "right"], properties: { question: { type: "integer" }, right: options } };
  return { type: "object", additionalProperties: false, required: ["items"], properties: { items: { type: "array", items: item } } };
}

/**
 * The questions on which a second look, without the key, found exactly the
 * same single right option; questions and options are numbered from 1. Null if
 * the answer does not follow the schema.
 */
export function agreedItems(value: unknown, items: readonly ProbeItem[]): ProbeItem[] | null {
  if (!isRecord(value) || !Array.isArray(value.items)) return null;
  const list = value.items as unknown[];
  return items.filter((item, i) => {
    const found = list.find((v) => isRecord(v) && v.question === i + 1) as Record<string, unknown> | undefined;
    return Array.isArray(found?.right) && found.right.length === 1 && found.right[0] === item.answer + 1;
  });
}

/** The grammar probe as errors and opportunities for the Grammar Profile. An "I don't know" is an error with no sentence to show. */
export function probeGrammarCounts(stages: readonly ProbeStage[]): GrammarCounts {
  const counts: GrammarCounts = {};
  for (const { items, answers } of stages) {
    items.forEach((item, i) => {
      if (!answers || !item.code) return;
      const into = (counts[item.code] ??= { errors: 0, opportunities: 0, examples: [] });
      into.opportunities++;
      const given = answers[i];
      if (given === item.answer) return;
      into.errors++;
      const sentence = (option: number) => filledSentence({ prompt: item.question }, item.options[option]!);
      if (given != null) into.examples.push({ sentence: sentence(given), corrected: sentence(item.answer) });
    });
  }
  return counts;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const isText = (value: unknown, max: number): value is string => typeof value === "string" && value.trim() !== "" && value.length <= max;
