import type { ContentSource, Priority, Reference } from "./catalogue";
import { PRIORITY_WEIGHT, readReferences, readSource } from "./catalogue";
import { Reader } from "./reader";

export const GRAMMAR_AREAS = ["tense-aspect", "noun-phrase", "sentence-structure", "prepositions", "verb-patterns"] as const;
export type GrammarArea = (typeof GRAMMAR_AREAS)[number];

/** A rating of impact on clarity or of frequency among Polish speakers at B2/C1. */
export const LEVELS = ["high", "medium", "low"] as const;
export type Level = (typeof LEVELS)[number];

const LEVEL_SCORE: Readonly<Record<Level, number>> = { high: 3, medium: 2, low: 1 };

/**
 * An item's priority: impact on clarity × frequency, each scored 3/2/1.
 * 9 high, 6 medium-high, 4 medium, 3 low-medium, 2 or 1 low.
 */
export function grammarPriority(clarity: Level, frequency: Level): Priority {
  const score = LEVEL_SCORE[clarity] * LEVEL_SCORE[frequency];
  if (score >= 9) return "high";
  if (score >= 6) return "medium-high";
  if (score >= 4) return "medium";
  if (score >= 3) return "low-medium";
  return "low";
}

/** The rungs of the Grammar Ladder, in order: recognise, correct in writing, say aloud, use freely. */
export const GRAMMAR_RUNGS = ["recognise", "correct", "say", "use"] as const;
export type GrammarRung = (typeof GRAMMAR_RUNGS)[number];

/**
 * choice: pick one of the options for the gap; gap: type the word for the gap;
 * correct: rewrite a wrong sentence; transform: rewrite a sentence using the cue;
 * prompt: a free-response question that needs the structure.
 */
export const PATTERN_KINDS = ["choice", "gap", "correct", "transform", "prompt"] as const;
export type PatternKind = (typeof PATTERN_KINDS)[number];

/** Which rungs each kind of pattern can serve. Correct and transform answers are said aloud on the "say" rung. */
export const KIND_RUNGS: Readonly<Record<PatternKind, readonly GrammarRung[]>> = {
  choice: ["recognise"],
  gap: ["recognise", "correct"],
  correct: ["correct", "say"],
  transform: ["correct", "say"],
  prompt: ["use"],
};

/** The gap a choice or gap item's prompt carries, once. */
export const GAP = "___";

/** A contrasting pair: what Polish speakers say, and the correct form. */
export interface GrammarExample {
  wrong: string;
  right: string;
  note?: string;
}

/** One exercise item, either a pattern's sample or one generated from the pattern. */
export interface ExerciseItem {
  prompt: string;
  /** The word or phrase a transform item must use. */
  cue?: string;
  /** The expected answer; every kind but prompt has one. */
  answer?: string;
  /** Other answers scored as correct. */
  accept?: string[];
}

/** How exercise items for an item are made: generated items are checked against it with `exerciseItemProblems`. */
export interface ItemPattern {
  /** Unique within the grammar item, e.g. `since-for-choice`. */
  id: string;
  kind: PatternKind;
  rungs: GrammarRung[];
  /** Shown to the Learner, in English. */
  instruction: string;
  /** The closed set of answers for a choice item (and optionally a gap item); `—` stands for no word. */
  options?: string[];
  sample: ExerciseItem;
  /** What a generated item should vary or avoid; read by the model that writes items. */
  guidance?: string;
}

export interface GrammarItem {
  code: string;
  title: string;
  area: GrammarArea;
  /** How much the error gets in the way of being understood. */
  clarity: Level;
  /** How often Polish speakers at B2/C1 make it, from the literature. */
  frequency: Level;
  /** Follows from clarity × frequency (`grammarPriority`). */
  priority: Priority;
  /** What Polish speakers do, in English. */
  error: string;
  /** The rule and why Poles get it wrong, in Polish, shown when a Grammar Target starts. */
  explanation: string;
  /** Where in speech or writing the item applies: what counts as an opportunity when a transcript is analysed. */
  opportunity: string;
  /** Why the item has its clarity and frequency. */
  rationale: string;
  examples: GrammarExample[];
  patterns: ItemPattern[];
  /** Numbers in the catalogue's `references`. */
  sources: number[];
  openQuestion?: string;
}

export interface GrammarCatalogue {
  version: number;
  source: ContentSource;
  references: Readonly<Record<string, Reference>>;
  /** In priority order. */
  items: GrammarItem[];
}

const gapCount = (s: string) => s.split(GAP).length - 1;

/**
 * Problems with one exercise item against its pattern, as plain messages (empty
 * when it fits). Takes untrusted input: used for each pattern's sample when the
 * catalogue loads, and for items a model generates from the pattern, so a
 * malformed item (no prompt, `accept` not a list) is reported, not thrown.
 */
export function exerciseItemProblems(pattern: ItemPattern, value: unknown): string[] {
  const r = new Reader();
  const item = readExerciseItem(r, value, "item");
  return r.problems.length > 0 ? r.problems : fitProblems(pattern, item);
}

function readExerciseItem(r: Reader, value: unknown, path: string): ExerciseItem {
  const o = r.object(value, path);
  r.noExtraKeys(o, ["prompt", "cue", "answer", "accept"], path);
  const cue = r.optionalString(o.cue, `${path}.cue`);
  const answer = r.optionalString(o.answer, `${path}.answer`);
  const accept = r.optionalArray(o.accept, `${path}.accept`, (v, p) => r.string(v, p));
  return {
    prompt: r.string(o.prompt, `${path}.prompt`),
    ...(cue === undefined ? {} : { cue }),
    ...(answer === undefined ? {} : { answer }),
    ...(accept === undefined ? {} : { accept }),
  };
}

/** Whether a well-formed item fits its pattern's kind and options. */
function fitProblems(pattern: ItemPattern, item: ExerciseItem): string[] {
  const problems: string[] = [];
  const { kind, options } = pattern;
  if (kind === "choice" || kind === "gap") {
    if (gapCount(item.prompt) !== 1) problems.push(`prompt must have exactly one gap ${GAP}`);
  } else if (gapCount(item.prompt) > 0) {
    problems.push(`a ${kind} item has no gap ${GAP}`);
  }
  if (kind === "prompt") {
    if (item.answer !== undefined) problems.push("a prompt item has no answer");
    if (item.accept !== undefined) problems.push("a prompt item has no accepted answers");
  } else if (item.answer === undefined) {
    problems.push(`a ${kind} item needs an answer`);
  }
  if (kind === "transform" && item.cue === undefined) problems.push("a transform item needs a cue");
  if (kind !== "transform" && item.cue !== undefined) problems.push(`a ${kind} item has no cue`);
  if (kind === "correct") {
    for (const answer of [item.answer, ...(item.accept ?? [])]) {
      if (answer !== undefined && answer.trim() === item.prompt.trim()) {
        problems.push(`answer ${JSON.stringify(answer)} must differ from the prompt`);
      }
    }
  }
  if (options !== undefined) {
    for (const answer of [item.answer, ...(item.accept ?? [])]) {
      if (answer !== undefined && !options.includes(answer)) {
        problems.push(`answer ${JSON.stringify(answer)} is not one of the options ${options.join(", ")}`);
      }
    }
  }
  return problems;
}

/**
 * Reads and validates the Grammar Catalogue. Throws a ContentError listing every
 * problem: unknown fields, bad enums, a priority that does not follow from clarity
 * and frequency, items out of priority order, an explanation not in Polish, a rung
 * of the Grammar Ladder without a pattern, a sample that does not fit its pattern,
 * duplicate codes, unknown references.
 */
export function loadGrammarCatalogue(data: unknown): GrammarCatalogue {
  const r = new Reader();
  const root = r.object(data, "grammarCatalogue");
  r.noExtraKeys(root, ["version", "title", "source", "references", "items"], "grammarCatalogue");
  r.string(root.title, "grammarCatalogue.title");

  const catalogue: GrammarCatalogue = {
    version: r.number(root.version, "grammarCatalogue.version", { integer: true, min: 1 }),
    source: readSource(r, root.source, "grammarCatalogue.source"),
    references: readReferences(r, root.references, "grammarCatalogue.references"),
    items: r.array(root.items, "grammarCatalogue.items", (v, p) => readItem(r, v, p), { minLength: 1 }),
  };

  const seen = new Set<string>();
  catalogue.items.forEach((item, i) => {
    const path = `grammarCatalogue.items[${i}]`;
    if (seen.has(item.code)) r.fail(`${path}.code`, `duplicate code ${item.code}`);
    seen.add(item.code);
    item.sources.forEach((n, j) => {
      if (!(String(n) in catalogue.references)) r.fail(`${path}.sources[${j}]`, `reference ${n} is not in grammarCatalogue.references`);
    });
    const previous = catalogue.items[i - 1];
    if (previous && PRIORITY_WEIGHT[item.priority] > PRIORITY_WEIGHT[previous.priority]) {
      r.fail(`${path}.priority`, `${item.code} (${item.priority}) comes after ${previous.code} (${previous.priority}): not in priority order`);
    }
  });

  r.throwIfAny("Grammar Catalogue");
  return catalogue;
}

/**
 * The catalogue read without checking it, for the Worker, which has 10 ms of CPU
 * time a request. The content tests validate the shipped file with `loadGrammarCatalogue`.
 */
export function trustedGrammarCatalogue(data: unknown): GrammarCatalogue {
  return data as GrammarCatalogue;
}

/** The item with this code; throws if the catalogue has none. */
export function grammarItem(catalogue: GrammarCatalogue, code: string): GrammarItem {
  const item = catalogue.items.find((i) => i.code === code);
  if (!item) throw new Error(`No item ${code} in Grammar Catalogue v${catalogue.version}`);
  return item;
}

const ITEM_KEYS = [
  "code", "title", "area", "clarity", "frequency", "priority", "error", "explanation",
  "opportunity", "rationale", "examples", "patterns", "sources", "openQuestion",
] as const;

function readItem(r: Reader, value: unknown, path: string): GrammarItem {
  const o = r.object(value, path);
  r.noExtraKeys(o, ITEM_KEYS, path);
  const code = r.string(o.code, `${path}.code`);
  if (code && !/^GR[1-9]\d*$/.test(code)) r.fail(`${path}.code`, "must be GR followed by a number");

  const clarity = r.oneOf(o.clarity, LEVELS, `${path}.clarity`);
  const frequency = r.oneOf(o.frequency, LEVELS, `${path}.frequency`);
  const expected = grammarPriority(clarity, frequency);
  // With a bad rating already reported, a priority message would name its fallback value, so skip it.
  const ratingsValid = (LEVELS as readonly unknown[]).includes(o.clarity) && (LEVELS as readonly unknown[]).includes(o.frequency);
  if (ratingsValid && o.priority !== expected) {
    r.fail(`${path}.priority`, `must be ${expected} for clarity ${clarity} × frequency ${frequency} (got ${JSON.stringify(o.priority)})`);
  }

  const explanation = r.string(o.explanation, `${path}.explanation`);
  if (explanation && !/[ąćęłńóśźż]/i.test(explanation)) r.fail(`${path}.explanation`, "must be in Polish (no Polish diacritics found)");

  const examples = r.array(o.examples, `${path}.examples`, (v, p): GrammarExample => {
    const e = r.object(v, p);
    r.noExtraKeys(e, ["wrong", "right", "note"], p);
    const wrong = r.string(e.wrong, `${p}.wrong`);
    const right = r.string(e.right, `${p}.right`);
    if (wrong && wrong === right) r.fail(p, "wrong and right must differ");
    const note = r.optionalString(e.note, `${p}.note`);
    return { wrong, right, ...(note === undefined ? {} : { note }) };
  }, { minLength: 2 });

  const patterns = r.array(o.patterns, `${path}.patterns`, (v, p) => readPattern(r, v, p), { minLength: 1 });
  const ids = new Set<string>();
  patterns.forEach((pattern, i) => {
    if (ids.has(pattern.id)) r.fail(`${path}.patterns[${i}].id`, `duplicate pattern id ${pattern.id}`);
    ids.add(pattern.id);
  });
  // A rung the pattern's kind cannot serve is already reported and does not count as covered.
  const covered = new Set(patterns.flatMap((p) => p.rungs.filter((rung) => KIND_RUNGS[p.kind].includes(rung))));
  for (const rung of GRAMMAR_RUNGS) {
    if (!covered.has(rung)) r.fail(`${path}.patterns`, `no pattern for rung ${rung}`);
  }

  const sources = r.array(o.sources, `${path}.sources`, (v, p) => r.number(v, p, { integer: true, min: 1 }), { minLength: 1 });
  const openQuestion = r.optionalString(o.openQuestion, `${path}.openQuestion`);
  return {
    code,
    title: r.string(o.title, `${path}.title`),
    area: r.oneOf(o.area, GRAMMAR_AREAS, `${path}.area`),
    clarity,
    frequency,
    priority: expected,
    error: r.string(o.error, `${path}.error`),
    explanation,
    opportunity: r.string(o.opportunity, `${path}.opportunity`),
    rationale: r.string(o.rationale, `${path}.rationale`),
    examples,
    patterns,
    sources,
    ...(openQuestion === undefined ? {} : { openQuestion }),
  };
}

function readPattern(r: Reader, value: unknown, path: string): ItemPattern {
  const o = r.object(value, path);
  r.noExtraKeys(o, ["id", "kind", "rungs", "instruction", "options", "sample", "guidance"], path);
  const id = r.string(o.id, `${path}.id`);
  if (id && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) r.fail(`${path}.id`, "must be kebab-case");
  const kind = r.oneOf(o.kind, PATTERN_KINDS, `${path}.kind`);
  const rungs = r.array(o.rungs, `${path}.rungs`, (v, p) => {
    const rung = r.oneOf(v, GRAMMAR_RUNGS, p);
    if (!KIND_RUNGS[kind].includes(rung)) r.fail(p, `a ${kind} pattern cannot serve rung ${rung}`);
    return rung;
  }, { minLength: 1 });
  if (new Set(rungs).size !== rungs.length) r.fail(`${path}.rungs`, "must not repeat a rung");

  const options = r.optionalArray(o.options, `${path}.options`, (v, p) => r.string(v, p));
  if (kind === "choice" && (options === undefined || options.length < 2)) r.fail(`${path}.options`, "a choice pattern needs at least 2 options");
  if (options !== undefined && kind !== "choice" && kind !== "gap") r.fail(`${path}.options`, `a ${kind} pattern has no options`);
  if (options !== undefined && new Set(options).size !== options.length) r.fail(`${path}.options`, "must not repeat an option");

  const sample = readExerciseItem(r, o.sample, `${path}.sample`);
  const guidance = r.optionalString(o.guidance, `${path}.guidance`);
  const pattern: ItemPattern = {
    id,
    kind,
    rungs,
    instruction: r.string(o.instruction, `${path}.instruction`),
    ...(options === undefined ? {} : { options }),
    sample,
    ...(guidance === undefined ? {} : { guidance }),
  };
  for (const problem of fitProblems(pattern, sample)) r.fail(`${path}.sample`, problem);
  return pattern;
}
