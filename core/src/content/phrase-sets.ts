import type { ContentSource, Reference } from "./catalogue";
import { readReferences, readSource } from "./catalogue";
import { LEVEL_BASES, RANGE_CEFR, readMisuse, readPolish, tokens, type LevelBasis, type Misuse, type RangeCatalogue } from "./range";
import { Reader } from "./reader";

export const PHRASE_SET_KINDS = ["phrasal-verb", "collocation"] as const;
export type PhraseSetKind = (typeof PHRASE_SET_KINDS)[number];

/** The letters every item code of a kind starts with (PV1, CO1). */
const KIND_CODE: Readonly<Record<PhraseSetKind, string>> = { "phrasal-verb": "PV", collocation: "CO" };

/** A2 is allowed for collocations that are easy to know and still come out as a word-for-word version of Polish. */
export const PHRASE_SET_CEFR = ["A2", ...RANGE_CEFR] as const;
export type PhraseSetCefr = (typeof PHRASE_SET_CEFR)[number];

export const PHRASE_SET_SIZE = 5;

export interface PhraseSetItem {
  code: string;
  /** The phrase to learn. */
  phrase: string;
  /** What the Learner would probably say instead; the prompt of the exercise. */
  plainer: string;
  /** Collocations only: the Polish wording that leads to the typical mistake. */
  polish?: string;
  cefr: PhraseSetCefr;
  levelBasis: LevelBasis;
  /** Meaning and use, in Polish. */
  explanation: string;
  examples: string[];
  mistake: Misuse;
}

/** Five items of one kind around one topic, learned together. */
export interface PhraseSet {
  code: string;
  kind: PhraseSetKind;
  topic: string;
  items: PhraseSetItem[];
}

export interface PhraseSets {
  version: number;
  /** The Range Catalogue version whose phrases the sets must not repeat. */
  rangeCatalogueVersion: number;
  source: ContentSource;
  references: Readonly<Record<string, Reference>>;
  /** Most useful first. */
  sets: PhraseSet[];
}

/**
 * Reads and validates the Phrase Sets against the Range Catalogue. Throws a
 * ContentError listing every problem: unknown fields, bad enums, a set that does
 * not have five items, a code that does not fit its kind, duplicate codes or
 * phrases, a phrase the Range Catalogue already has, Polish text that is not in
 * Polish, a collocation without the Polish wording behind the mistake.
 */
export function loadPhraseSets(data: unknown, range: RangeCatalogue): PhraseSets {
  const r = new Reader();
  const root = r.object(data, "phraseSets");
  r.noExtraKeys(root, ["version", "title", "rangeCatalogueVersion", "source", "references", "sets"], "phraseSets");
  r.string(root.title, "phraseSets.title");
  const rangeCatalogueVersion = r.number(root.rangeCatalogueVersion, "phraseSets.rangeCatalogueVersion", { integer: true, min: 1 });
  if (rangeCatalogueVersion !== range.version) {
    r.fail("phraseSets.rangeCatalogueVersion", `is ${rangeCatalogueVersion} but the loaded Range Catalogue is v${range.version}`);
  }

  const phraseSets: PhraseSets = {
    version: r.number(root.version, "phraseSets.version", { integer: true, min: 1 }),
    rangeCatalogueVersion,
    source: readSource(r, root.source, "phraseSets.source"),
    references: readReferences(r, root.references, "phraseSets.references"),
    sets: r.array(root.sets, "phraseSets.sets", (v, p) => readSet(r, v, p), { minLength: 1 }),
  };

  const rangeForms = new Map(range.items.flatMap((i) => (i.forms ?? []).map((f) => [key(f.text), i.code] as const)));
  const codes = new Set<string>();
  const phrases = new Map<string, string>();
  phraseSets.sets.forEach((set, s) => {
    const path = `phraseSets.sets[${s}]`;
    if (codes.has(set.code)) r.fail(`${path}.code`, `duplicate code ${set.code}`);
    codes.add(set.code);
    set.items.forEach((item, i) => {
      const itemPath = `${path}.items[${i}]`;
      if (codes.has(item.code)) r.fail(`${itemPath}.code`, `duplicate code ${item.code}`);
      codes.add(item.code);
      const phrase = key(item.phrase);
      const twin = phrases.get(phrase);
      if (twin) r.fail(`${itemPath}.phrase`, `${JSON.stringify(item.phrase)} is already item ${twin}`);
      else phrases.set(phrase, item.code);
      const rangeCode = rangeForms.get(phrase);
      if (rangeCode) r.fail(`${itemPath}.phrase`, `${JSON.stringify(item.phrase)} is already ${rangeCode} in the Range Catalogue`);
    });
  });

  r.throwIfAny("Phrase Sets");
  return phraseSets;
}

/**
 * The sets read without checking them, for the Worker, as with
 * `trustedRangeCatalogue`. The content tests validate the shipped file.
 */
export function trustedPhraseSets(data: unknown): PhraseSets {
  return data as PhraseSets;
}

/** The item with this code; throws if no set has it. */
export function phraseSetItem(phraseSets: PhraseSets, code: string): PhraseSetItem {
  const item = phraseSets.sets.flatMap((s) => s.items).find((i) => i.code === code);
  if (!item) throw new Error(`No item ${code} in Phrase Sets v${phraseSets.version}`);
  return item;
}

/** A phrase without case or punctuation, for comparing phrases. */
function key(phrase: string): string {
  return tokens(phrase).join(" ");
}

function readSet(r: Reader, value: unknown, path: string): PhraseSet {
  const o = r.object(value, path);
  r.noExtraKeys(o, ["code", "kind", "topic", "items"], path);
  const code = r.string(o.code, `${path}.code`);
  if (code && !/^PS[1-9]\d*$/.test(code)) r.fail(`${path}.code`, "must be PS followed by a number");
  const kind = r.oneOf(o.kind, PHRASE_SET_KINDS, `${path}.kind`);
  // With a bad kind already reported, problems that follow from its fallback would mislead, so skip them.
  const kindValid = (PHRASE_SET_KINDS as readonly unknown[]).includes(o.kind);
  const items = r.array(o.items, `${path}.items`, (v, p) => readItem(r, v, p, kindValid ? kind : undefined));
  if (Array.isArray(o.items) && items.length !== PHRASE_SET_SIZE) {
    r.fail(`${path}.items`, `must have ${PHRASE_SET_SIZE} items (got ${items.length})`);
  }
  return { code, kind, topic: r.string(o.topic, `${path}.topic`), items };
}

const ITEM_KEYS = ["code", "phrase", "plainer", "polish", "cefr", "levelBasis", "explanation", "examples", "mistake"] as const;

function readItem(r: Reader, value: unknown, path: string, kind: PhraseSetKind | undefined): PhraseSetItem {
  const o = r.object(value, path);
  r.noExtraKeys(o, ITEM_KEYS, path);
  const code = r.string(o.code, `${path}.code`);
  if (code && kind && !new RegExp(`^${KIND_CODE[kind]}[1-9]\\d*$`).test(code)) {
    r.fail(`${path}.code`, `must be ${KIND_CODE[kind]} followed by a number for a ${kind}`);
  }
  const polish = r.optionalString(o.polish, `${path}.polish`);
  if (kind === "collocation" && o.polish === undefined) r.fail(`${path}.polish`, "a collocation needs the Polish wording behind the mistake");
  if (kind === "phrasal-verb" && o.polish !== undefined) r.fail(`${path}.polish`, "only a collocation has this field");
  return {
    code,
    phrase: r.string(o.phrase, `${path}.phrase`),
    plainer: r.string(o.plainer, `${path}.plainer`),
    ...(polish === undefined ? {} : { polish }),
    cefr: r.oneOf(o.cefr, PHRASE_SET_CEFR, `${path}.cefr`),
    levelBasis: r.oneOf(o.levelBasis, LEVEL_BASES, `${path}.levelBasis`),
    explanation: readPolish(r, o.explanation, `${path}.explanation`),
    examples: r.array(o.examples, `${path}.examples`, (v, p) => r.string(v, p), { minLength: 2 }),
    mistake: readMisuse(r, o.mistake, `${path}.mistake`),
  };
}
