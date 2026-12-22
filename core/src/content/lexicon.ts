import { isPhoneme, isVowel, parsePronunciation, type Segment } from "../phonemes";
import { Reader } from "./reader";

/**
 * The pronunciation lexicon: the CMU Pronouncing Dictionary converted to
 * Azure en-US IPA plus reviewed additions. Pronunciations stay as strings and
 * are parsed on lookup, so loading the whole dictionary stays cheap.
 */
export interface Lexicon {
  version: number;
  size: number;
  /** All pronunciations of a lower-case word, in lexicon notation (`d ɪ v ˈɛ l ə p`). */
  readonly entries: Pick<ReadonlyMap<string, readonly string[]>, "get" | "has">;
}

/**
 * The lexicon read without validation and without copying its 126,000 words:
 * lookups go straight to the parsed JSON. For the Worker, where loading must
 * stay cheap; the shipped file is validated by the content tests with
 * `loadLexicon`.
 */
export function trustedLexicon(data: { version: number; entries: Record<string, readonly string[]> }): Lexicon {
  const raw = data.entries;
  return {
    version: data.version,
    // Counted only when asked for.
    get size() {
      return Object.keys(raw).length;
    },
    entries: {
      get: (word) => (Object.hasOwn(raw, word) ? raw[word] : undefined),
      has: (word) => Object.hasOwn(raw, word),
    },
  };
}

/**
 * Reads and validates the lexicon. Throws a ContentError listing every bad
 * entry: a phoneme outside Azure's en-US set, a stress mark on a consonant,
 * an upper-case or empty word.
 */
export function loadLexicon(data: unknown): Lexicon & { entries: ReadonlyMap<string, readonly string[]> } {
  const r = new Reader();
  const root = r.object(data, "lexicon");
  if (root.phonemeSet !== "azure-en-us-ipa") r.fail("lexicon.phonemeSet", 'must be "azure-en-us-ipa"');
  const version = r.number(root.version, "lexicon.version", { integer: true, min: 1 });
  const raw = r.object(root.entries, "lexicon.entries");
  const entries = new Map<string, readonly string[]>();
  for (const [word, value] of Object.entries(raw)) {
    const path = `lexicon.entries[${JSON.stringify(word)}]`;
    if (word !== word.toLowerCase() || word.trim() === "") r.fail(path, "word must be lower case and non-empty");
    const variants = r.array(value, path, (v, p) => r.string(v, p), { minLength: 1 });
    variants.forEach((v, i) => checkPronunciation(r, v, `${path}[${i}]`));
    entries.set(word, variants);
  }
  if (entries.size === 0) r.fail("lexicon.entries", "must not be empty");
  r.throwIfAny("Lexicon");
  return { version, size: entries.size, entries };
}

// A fast check of the notation without building segments for 126,000 words.
function checkPronunciation(r: Reader, pronunciation: string, path: string): void {
  for (const token of pronunciation.split(" ")) {
    const stressed = token.startsWith("ˈ") || token.startsWith("ˌ");
    const symbol = stressed ? token.slice(1) : token;
    if (!isPhoneme(symbol)) {
      r.fail(path, `"${symbol}" in "${pronunciation}" is not an Azure en-US phoneme`);
    } else if (stressed && !isVowel(symbol)) {
      r.fail(path, `a stress mark on consonant "${symbol}" in "${pronunciation}"`);
    }
  }
}

/** Every pronunciation of a word (any case), or an empty list when the lexicon lacks it. */
export function pronunciations(lexicon: Lexicon, word: string): Segment[][] {
  return (lexicon.entries.get(word.toLowerCase()) ?? []).map(parsePronunciation);
}

/**
 * The words of a text, lower-cased, as the lexicon spells them: letters with
 * inner apostrophes or hyphens (`don't`, `back-end`). Punctuation and capitals
 * used to mark stress (`I WANT to GO`) are dropped.
 */
export function wordsOf(text: string): string[] {
  return (text.toLowerCase().replace(/[’‘]/g, "'").match(/[a-z]+(?:['-][a-z]+)*/g) ?? []);
}

/** The words of a text that the lexicon does not cover, each once. */
export function missingWords(lexicon: Lexicon, text: string): string[] {
  return [...new Set(wordsOf(text).filter((w) => !lexicon.entries.has(w)))];
}
