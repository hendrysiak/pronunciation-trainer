import type { ContentSource, Priority, Reference } from "./catalogue";
import { PRIORITY_WEIGHT, readReferences, readSource } from "./catalogue";
import { LEVELS, grammarPriority, type GrammarCatalogue, type Level } from "./grammar";
import { Reader } from "./reader";

export const RANGE_KINDS = ["phrase", "structure"] as const;
export type RangeKind = (typeof RANGE_KINDS)[number];

/** The letters every code of a kind starts with (RP1, RS1). */
const KIND_CODE: Readonly<Record<RangeKind, string>> = { phrase: "RP", structure: "RS" };

export const RANGE_CEFR = ["B1", "B2", "C1", "C2"] as const;
export type RangeCefr = (typeof RANGE_CEFR)[number];

/** Where an item's level comes from; unconfirmed: an estimate not found in either profile. */
export const LEVEL_BASES = ["english-grammar-profile", "english-vocabulary-profile", "unconfirmed"] as const;
export type LevelBasis = (typeof LEVEL_BASES)[number];

export const REGISTERS = ["informal", "neutral", "formal"] as const;
export type Register = (typeof REGISTERS)[number];

/** Stands for one to `MAX_SLOT_WORDS` words in a form: `take … for granted`. */
export const SLOT = "…";
export const MAX_SLOT_WORDS = 6;

/** Wording that counts as a use of a phrase. */
export interface PhraseForm {
  text: string;
  /** True for an inflected or alternative form that no example shows. */
  variant?: boolean;
}

/** A way the item is commonly misused, and the correct version. */
export interface Misuse {
  wrong: string;
  right: string;
  note?: string;
}

export interface RangeItem {
  code: string;
  kind: RangeKind;
  title: string;
  cefr: RangeCefr;
  levelBasis: LevelBasis;
  /** How useful it is in the Learner's work and everyday talk. */
  usefulness: Level;
  /** How likely a Polish speaker is to avoid it and say something plainer. */
  avoidance: Level;
  /** Follows from usefulness × avoidance (`rangePriority`). */
  priority: Priority;
  register: Register;
  /** When it sounds right and when it sounds odd, in Polish. */
  registerNote: string;
  /** Meaning and use, in Polish. */
  explanation: string;
  /** Natural sentences that use the item. */
  examples: string[];
  /** The forms that count as a use; phrases only. */
  forms?: PhraseForm[];
  /** Where in a conversation the item fits, for the model that finds chances. */
  fits: string;
  misuses: Misuse[];
  /** Why the item has its usefulness, avoidance and level. */
  rationale: string;
  /** The Grammar Catalogue item that covers errors in the same form. */
  grammarCode?: string;
  /** Numbers in the catalogue's `references`. */
  sources: number[];
}

export interface RangeCatalogue {
  version: number;
  /** The Grammar Catalogue version whose codes the items link to. */
  grammarCatalogueVersion: number;
  source: ContentSource;
  references: Readonly<Record<string, Reference>>;
  /** In priority order. */
  items: RangeItem[];
}

/** An item's priority: usefulness × avoidance, on the same scale as `grammarPriority`. */
export function rangePriority(usefulness: Level, avoidance: Level): Priority {
  return grammarPriority(usefulness, avoidance);
}

/** Lower-case words without punctuation; a hyphen separates words, an apostrophe does not. */
export function tokens(text: string): string[] {
  return text.toLowerCase().replace(/[’‘]/g, "'").match(/…|[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu) ?? [];
}

/**
 * Whether `text` contains the form as whole words within one sentence, ignoring
 * case, punctuation and quote style.
 */
export function containsForm(text: string, form: string): boolean {
  const wanted = tokens(form);
  return wanted.length > 0 && text.split(/[.!?]+(?=["'”’)]*(?:\s|$))/).some((sentence) => sentenceContains(sentence, wanted));
}

function sentenceContains(sentence: string, wanted: readonly string[]): boolean {
  // The slot mark has a meaning only in the form: a transcript may use it for a pause.
  const words = tokens(sentence).filter((w) => w !== SLOT);
  const matchesAt = (w: number, f: number): boolean => {
    if (f === wanted.length) return true;
    if (wanted[f] !== SLOT) return words[w] === wanted[f] && matchesAt(w + 1, f + 1);
    for (let n = 1; n <= MAX_SLOT_WORDS && w + n <= words.length; n++) {
      if (matchesAt(w + n, f + 1)) return true;
    }
    return false;
  };
  return words.some((_, start) => matchesAt(start, 0));
}

/**
 * Reads and validates the Range Catalogue against the Grammar Catalogue it links
 * to. Throws a ContentError listing every problem: unknown fields, bad enums, a
 * priority that does not follow from usefulness and avoidance, items out of
 * priority order, Polish text that is not in Polish, a phrase without forms or
 * with a form no example shows, a structure with forms, links to unknown grammar
 * items, duplicate codes, unknown references.
 */
export function loadRangeCatalogue(data: unknown, grammar: GrammarCatalogue): RangeCatalogue {
  const r = new Reader();
  const root = r.object(data, "rangeCatalogue");
  r.noExtraKeys(root, ["version", "title", "grammarCatalogueVersion", "source", "references", "items"], "rangeCatalogue");
  r.string(root.title, "rangeCatalogue.title");
  const grammarCatalogueVersion = r.number(root.grammarCatalogueVersion, "rangeCatalogue.grammarCatalogueVersion", { integer: true, min: 1 });
  if (grammarCatalogueVersion !== grammar.version) {
    r.fail("rangeCatalogue.grammarCatalogueVersion", `is ${grammarCatalogueVersion} but the loaded Grammar Catalogue is v${grammar.version}`);
  }

  const catalogue: RangeCatalogue = {
    version: r.number(root.version, "rangeCatalogue.version", { integer: true, min: 1 }),
    grammarCatalogueVersion,
    source: readSource(r, root.source, "rangeCatalogue.source"),
    references: readReferences(r, root.references, "rangeCatalogue.references"),
    items: r.array(root.items, "rangeCatalogue.items", (v, p) => readItem(r, v, p), { minLength: 1 }),
  };

  const grammarCodes = new Set(grammar.items.map((i) => i.code));
  const seen = new Set<string>();
  catalogue.items.forEach((item, i) => {
    const path = `rangeCatalogue.items[${i}]`;
    if (seen.has(item.code)) r.fail(`${path}.code`, `duplicate code ${item.code}`);
    seen.add(item.code);
    if (item.grammarCode && !grammarCodes.has(item.grammarCode)) {
      r.fail(`${path}.grammarCode`, `${item.grammarCode} is not in Grammar Catalogue v${grammar.version}`);
    }
    item.sources.forEach((n, j) => {
      if (!(String(n) in catalogue.references)) r.fail(`${path}.sources[${j}]`, `reference ${n} is not in rangeCatalogue.references`);
    });
    const previous = catalogue.items[i - 1];
    if (previous && PRIORITY_WEIGHT[item.priority] > PRIORITY_WEIGHT[previous.priority]) {
      r.fail(`${path}.priority`, `${item.code} (${item.priority}) comes after ${previous.code} (${previous.priority}): not in priority order`);
    }
  });

  r.throwIfAny("Range Catalogue");
  return catalogue;
}

/**
 * The catalogue read without checking it, for the Worker: validating takes about
 * 10 ms, all the CPU time a request has on the free plan. The content tests
 * validate the shipped file with `loadRangeCatalogue`.
 */
export function trustedRangeCatalogue(data: unknown): RangeCatalogue {
  return data as RangeCatalogue;
}

/** The item with this code; throws if the catalogue has none. */
export function rangeItem(catalogue: RangeCatalogue, code: string): RangeItem {
  const item = catalogue.items.find((i) => i.code === code);
  if (!item) throw new Error(`No item ${code} in Range Catalogue v${catalogue.version}`);
  return item;
}

const ITEM_KEYS = [
  "code", "kind", "title", "cefr", "levelBasis", "usefulness", "avoidance", "priority", "register", "registerNote",
  "explanation", "examples", "forms", "fits", "misuses", "rationale", "grammarCode", "sources",
] as const;

function readItem(r: Reader, value: unknown, path: string): RangeItem {
  const o = r.object(value, path);
  r.noExtraKeys(o, ITEM_KEYS, path);
  const kindValid = (RANGE_KINDS as readonly unknown[]).includes(o.kind);
  const kind = r.oneOf(o.kind, RANGE_KINDS, `${path}.kind`);
  const code = r.string(o.code, `${path}.code`);
  if (code && kindValid && !new RegExp(`^${KIND_CODE[kind]}[1-9]\\d*$`).test(code)) {
    r.fail(`${path}.code`, `must be ${KIND_CODE[kind]} followed by a number for a ${kind}`);
  }

  const usefulness = r.oneOf(o.usefulness, LEVELS, `${path}.usefulness`);
  const avoidance = r.oneOf(o.avoidance, LEVELS, `${path}.avoidance`);
  const priority = rangePriority(usefulness, avoidance);
  // With a bad rating already reported, a priority message would name its fallback value, so skip it.
  const ratingsValid = (LEVELS as readonly unknown[]).includes(o.usefulness) && (LEVELS as readonly unknown[]).includes(o.avoidance);
  if (ratingsValid && o.priority !== priority) {
    r.fail(`${path}.priority`, `must be ${priority} for usefulness ${usefulness} × avoidance ${avoidance} (got ${JSON.stringify(o.priority)})`);
  }

  const examples = r.array(o.examples, `${path}.examples`, (v, p) => r.string(v, p), { minLength: 3 });
  const forms = r.optionalArray(o.forms, `${path}.forms`, (v, p) => readForm(r, v, p, examples));
  if (kindValid && kind === "phrase" && !forms?.length) r.fail(`${path}.forms`, "a phrase needs at least one form");
  if (kindValid && kind === "structure" && forms !== undefined) r.fail(`${path}.forms`, "a structure has no forms");
  const seen = new Set<string>();
  forms?.forEach((form, i) => {
    const key = tokens(form.text).join(" ");
    if (seen.has(key)) r.fail(`${path}.forms[${i}].text`, `duplicate form ${JSON.stringify(form.text)}`);
    seen.add(key);
  });

  const grammarCode = r.optionalString(o.grammarCode, `${path}.grammarCode`);
  return {
    code,
    kind,
    title: r.string(o.title, `${path}.title`),
    cefr: r.oneOf(o.cefr, RANGE_CEFR, `${path}.cefr`),
    levelBasis: r.oneOf(o.levelBasis, LEVEL_BASES, `${path}.levelBasis`),
    usefulness,
    avoidance,
    priority,
    register: r.oneOf(o.register, REGISTERS, `${path}.register`),
    registerNote: readPolish(r, o.registerNote, `${path}.registerNote`),
    explanation: readPolish(r, o.explanation, `${path}.explanation`),
    examples,
    ...(forms === undefined ? {} : { forms }),
    fits: r.string(o.fits, `${path}.fits`),
    misuses: r.array(o.misuses, `${path}.misuses`, (v, p) => readMisuse(r, v, p), { minLength: 1 }),
    rationale: r.string(o.rationale, `${path}.rationale`),
    ...(grammarCode === undefined ? {} : { grammarCode }),
    sources: r.array(o.sources, `${path}.sources`, (v, p) => r.number(v, p, { integer: true, min: 1 }), { minLength: 1 }),
  };
}

function readForm(r: Reader, value: unknown, path: string, examples: readonly string[]): PhraseForm {
  const o = r.object(value, path);
  r.noExtraKeys(o, ["text", "variant"], path);
  const text = r.string(o.text, `${path}.text`);
  const variant = o.variant === undefined ? undefined : r.boolean(o.variant, `${path}.variant`);
  const words = tokens(text);
  if (text && (words.length === 0 || words[0] === SLOT || words.at(-1) === SLOT)) {
    r.fail(`${path}.text`, `must start and end with a word, not ${SLOT}`);
  } else if (text && !variant && !examples.some((e) => containsForm(e, text))) {
    r.fail(`${path}.text`, `${JSON.stringify(text)} is in none of the examples and is not marked as a variant`);
  }
  return { text, ...(variant === undefined ? {} : { variant }) };
}

export function readMisuse(r: Reader, value: unknown, path: string): Misuse {
  const o = r.object(value, path);
  r.noExtraKeys(o, ["wrong", "right", "note"], path);
  const wrong = r.string(o.wrong, `${path}.wrong`);
  const right = r.string(o.right, `${path}.right`);
  if (wrong && wrong === right) r.fail(path, "wrong and right must differ");
  const note = r.optionalString(o.note, `${path}.note`);
  return { wrong, right, ...(note === undefined ? {} : { note }) };
}

export function readPolish(r: Reader, value: unknown, path: string): string {
  const text = r.string(value, path);
  if (text && !/[ąćęłńóśźż]/i.test(text)) r.fail(path, "must be in Polish (no Polish diacritics found)");
  return text;
}
