import type { Catalogue, ContentSource, Reference } from "./catalogue";
import { checkIpa, readReferences, readSource } from "./catalogue";
import { Reader } from "./reader";

export const WORD_TAGS = ["it", "everyday"] as const;
export type WordTag = (typeof WORD_TAGS)[number];

/** research: the word comes from a cited study; own-selection: a hypothesis for the diagnosis to confirm. */
export const WORD_BASES = ["research", "own-selection"] as const;
export type WordBasis = (typeof WORD_BASES)[number];

export interface WordListEntry {
  word: string;
  /** General American pronunciation in Azure en-US IPA. */
  ipa: string;
  /** Other accepted GA pronunciations (e.g. `ˈɹutɚ` for router). */
  alternatives?: string[];
  tag: WordTag;
  /** The typical Polish pronunciation, in loose notation (e.g. `[ˈdata]`). */
  typicalError: string;
  /** Error Catalogue codes the word trains. */
  codes: string[];
  /** True when the word is mispronounced "from spelling". */
  spelling: boolean;
  basis: WordBasis;
  /** Numbers in the list's `references`; required for research words. */
  sources: number[];
  /** Only reviewed, never said in a diagnosis: words added later must not make diagnoses longer or change what they measure. */
  reviewOnly?: boolean;
  remark?: string;
}

export interface WordList {
  version: number;
  /** The Error Catalogue version whose codes the list uses. */
  catalogueVersion: number;
  source: ContentSource;
  references: Readonly<Record<string, Reference>>;
  words: WordListEntry[];
}

/**
 * Reads and validates the Word List against the Error Catalogue it refers to.
 * Throws a ContentError listing every problem: IPA outside Azure's en-US set,
 * unknown catalogue codes, a research word without a source, duplicates.
 */
export function loadWordList(data: unknown, catalogue: Catalogue): WordList {
  const r = new Reader();
  const root = r.object(data, "wordList");
  r.noExtraKeys(root, ["version", "title", "catalogueVersion", "source", "phonemeSet", "references", "words"], "wordList");
  r.string(root.title, "wordList.title");
  if (root.phonemeSet !== "azure-en-us-ipa") r.fail("wordList.phonemeSet", 'must be "azure-en-us-ipa"');
  const catalogueVersion = r.number(root.catalogueVersion, "wordList.catalogueVersion", { integer: true, min: 1 });
  if (catalogueVersion !== catalogue.version) {
    r.fail("wordList.catalogueVersion", `is ${catalogueVersion} but the loaded Error Catalogue is v${catalogue.version}`);
  }
  const references = readReferences(r, root.references, "wordList.references");
  const codes = new Set(catalogue.items.map((i) => i.code));

  const words = r.array(root.words, "wordList.words", (value, path): WordListEntry => {
    const o = r.object(value, path);
    r.noExtraKeys(o, ["word", "ipa", "alternatives", "tag", "typicalError", "codes", "spelling", "basis", "sources", "reviewOnly", "remark"], path);
    const ipa = r.string(o.ipa, `${path}.ipa`);
    checkIpa(r, ipa, `${path}.ipa`);
    const alternatives = r.optionalArray(o.alternatives, `${path}.alternatives`, (v, p) => {
      const alt = r.string(v, p);
      checkIpa(r, alt, p);
      return alt;
    });
    const entryCodes = r.array(o.codes, `${path}.codes`, (v, p) => {
      const code = r.string(v, p);
      if (code && !codes.has(code)) r.fail(p, `${code} is not in Error Catalogue v${catalogue.version}`);
      return code;
    });
    const spelling = r.boolean(o.spelling, `${path}.spelling`);
    if (entryCodes.length === 0 && !spelling) r.fail(path, "needs at least one catalogue code or spelling: true");
    const basis = r.oneOf(o.basis, WORD_BASES, `${path}.basis`);
    const sources = r.array(o.sources, `${path}.sources`, (v, p) => {
      const n = r.number(v, p, { integer: true, min: 1 });
      if (!(String(n) in references)) r.fail(p, `reference ${n} is not in wordList.references`);
      return n;
    });
    if (basis === "research" && sources.length === 0) r.fail(`${path}.sources`, "a research word needs at least one source");
    const reviewOnly = o.reviewOnly === undefined ? undefined : r.boolean(o.reviewOnly, `${path}.reviewOnly`);
    const remark = r.optionalString(o.remark, `${path}.remark`);
    return {
      word: r.string(o.word, `${path}.word`),
      ipa,
      ...(alternatives === undefined ? {} : { alternatives }),
      tag: r.oneOf(o.tag, WORD_TAGS, `${path}.tag`),
      typicalError: r.string(o.typicalError, `${path}.typicalError`),
      codes: entryCodes,
      spelling,
      basis,
      sources,
      ...(reviewOnly === undefined ? {} : { reviewOnly }),
      ...(remark === undefined ? {} : { remark }),
    };
  }, { minLength: 1 });

  const seen = new Set<string>();
  words.forEach((w, i) => {
    const key = w.word.toLowerCase();
    if (seen.has(key)) r.fail(`wordList.words[${i}].word`, `duplicate word ${w.word}`);
    seen.add(key);
  });

  const version = r.number(root.version, "wordList.version", { integer: true, min: 1 });
  const source = readSource(r, root.source, "wordList.source");
  r.throwIfAny("Word List");
  return { version, catalogueVersion, source, references, words };
}
