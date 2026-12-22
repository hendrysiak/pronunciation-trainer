import type { Catalogue, MinimalPair } from "./catalogue";
import { checkIpa } from "./catalogue";
import { wordsOf } from "./lexicon";
import { Reader } from "./reader";

/** Every hard catalogue item needs at least this many minimal pairs for a practice session. */
export const MIN_PAIRS_PER_HARD_ITEM = 6;

export interface ExerciseSet {
  /** Pairs read as one recording each (a, then b). */
  minimalPairs: MinimalPair[];
}

export interface ExerciseSets {
  version: number;
  /** The Error Catalogue version whose codes the sets use. */
  catalogueVersion: number;
  /** By catalogue code; items with no set practise with the catalogue's own pairs and examples. */
  items: Readonly<Record<string, ExerciseSet>>;
}

/**
 * Reads and validates the exercise sets against the Error Catalogue. Throws a
 * ContentError listing every problem: unknown codes, IPA outside Azure's en-US
 * set, a pair of the same word, a word twice in one item, and a hard item with
 * fewer than MIN_PAIRS_PER_HARD_ITEM pairs.
 */
export function loadExerciseSets(data: unknown, catalogue: Catalogue): ExerciseSets {
  const r = new Reader();
  const root = r.object(data, "exerciseSets");
  r.noExtraKeys(root, ["version", "title", "catalogueVersion", "phonemeSet", "note", "items"], "exerciseSets");
  r.string(root.title, "exerciseSets.title");
  r.optionalString(root.note, "exerciseSets.note");
  if (root.phonemeSet !== "azure-en-us-ipa") r.fail("exerciseSets.phonemeSet", 'must be "azure-en-us-ipa"');
  const version = r.number(root.version, "exerciseSets.version", { integer: true, min: 1 });
  const catalogueVersion = r.number(root.catalogueVersion, "exerciseSets.catalogueVersion", { integer: true, min: 1 });
  if (catalogueVersion !== catalogue.version) {
    r.fail("exerciseSets.catalogueVersion", `is ${catalogueVersion} but the loaded Error Catalogue is v${catalogue.version}`);
  }

  const codes = new Set(catalogue.items.map((i) => i.code));
  const itemsRaw = r.object(root.items, "exerciseSets.items");
  const items: Record<string, ExerciseSet> = {};
  for (const [code, value] of Object.entries(itemsRaw)) {
    const path = `exerciseSets.items.${code}`;
    if (!codes.has(code)) r.fail(path, `${code} is not in Error Catalogue v${catalogue.version}`);
    const o = r.object(value, path);
    r.noExtraKeys(o, ["minimalPairs"], path);
    const seen = new Set<string>();
    const minimalPairs = r.array(o.minimalPairs, `${path}.minimalPairs`, (v, p): MinimalPair => {
      const pair = r.object(v, p);
      r.noExtraKeys(pair, ["a", "b"], p);
      const a = transcribed(r, pair.a, `${p}.a`);
      const b = transcribed(r, pair.b, `${p}.b`);
      if (a.word.toLowerCase() === b.word.toLowerCase()) r.fail(p, `pairs "${a.word}" with itself`);
      const key = `${a.word.toLowerCase()}/${b.word.toLowerCase()}`;
      if (seen.has(key)) r.fail(p, `duplicate pair ${a.word}/${b.word}`);
      seen.add(key);
      return { a, b };
    }, { minLength: 1 });
    items[code] = { minimalPairs };
  }
  for (const item of catalogue.items) {
    if (item.measure !== "hard") continue;
    const count = items[item.code]?.minimalPairs.length ?? 0;
    if (count < MIN_PAIRS_PER_HARD_ITEM) {
      r.fail(`exerciseSets.items.${item.code}`, `a hard item needs at least ${MIN_PAIRS_PER_HARD_ITEM} minimal pairs, has ${count}`);
    }
  }
  r.throwIfAny("Exercise sets");
  return { version, catalogueVersion, items };
}

function transcribed(r: Reader, value: unknown, path: string): { word: string; ipa: string } {
  const o = r.object(value, path);
  r.noExtraKeys(o, ["word", "ipa"], path);
  const word = r.string(o.word, `${path}.word`);
  if (word && wordsOf(word).length !== 1) r.fail(`${path}.word`, `must be one word, not "${word}"`);
  const ipa = r.string(o.ipa, `${path}.ipa`);
  checkIpa(r, ipa, `${path}.ipa`);
  return { word, ipa };
}
