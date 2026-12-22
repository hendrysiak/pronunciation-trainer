import type { Catalogue, MinimalPair } from "./catalogue";
import { checkIpa } from "./catalogue";
import { wordsOf } from "./lexicon";
import { readChunk, type Chunk } from "./passage";
import { Reader } from "./reader";

/** Every hard catalogue item needs at least this many minimal pairs for a practice session. */
export const MIN_PAIRS_PER_HARD_ITEM = 6;

/** Every item needs at least this many sentences and shadowing lines (one session of each), and prompts. */
export const MIN_LINES_PER_ITEM = 6;
export const MIN_PROMPTS_PER_ITEM = 2;

/** What each Exercise Ladder rung practises for one catalogue item. */
export interface ExerciseSet {
  /** Pairs read as one recording each (a, then b); empty for an item that has none. */
  minimalPairs: MinimalPair[];
  /** Sentences full of the item, read aloud. */
  sentences: Chunk[];
  /** Short everyday lines, said along with the model voice or right after it. */
  shadowing: Chunk[];
  /** Free-response prompts that invite the item. */
  prompts: string[];
}

export interface ExerciseSets {
  version: number;
  /** The Error Catalogue version whose codes the sets use. */
  catalogueVersion: number;
  /** By catalogue code, every item. An item without pairs starts with the catalogue's own pairs and examples. */
  items: Readonly<Record<string, ExerciseSet>>;
}

/**
 * Reads and validates the exercise sets against the Error Catalogue. Throws a
 * ContentError listing every problem: unknown codes, IPA outside Azure's en-US
 * set, a pair of the same word, a word twice in one item, a hard item with
 * fewer than MIN_PAIRS_PER_HARD_ITEM pairs, and an item short of sentences,
 * shadowing lines or prompts.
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
    r.noExtraKeys(o, ["minimalPairs", "sentences", "shadowing", "prompts"], path);
    const seen = new Set<string>();
    const minimalPairs = r.optionalArray(o.minimalPairs, `${path}.minimalPairs`, (v, p): MinimalPair => {
      const pair = r.object(v, p);
      r.noExtraKeys(pair, ["a", "b"], p);
      const a = transcribed(r, pair.a, `${p}.a`);
      const b = transcribed(r, pair.b, `${p}.b`);
      if (a.word.toLowerCase() === b.word.toLowerCase()) r.fail(p, `pairs "${a.word}" with itself`);
      const key = `${a.word.toLowerCase()}/${b.word.toLowerCase()}`;
      if (seen.has(key)) r.fail(p, `duplicate pair ${a.word}/${b.word}`);
      seen.add(key);
      return { a, b };
    }) ?? [];
    const lines = (key: "sentences" | "shadowing") =>
      r.array(o[key], `${path}.${key}`, (v, p) => readChunk(r, v, p), { minLength: MIN_LINES_PER_ITEM });
    items[code] = {
      minimalPairs,
      sentences: lines("sentences"),
      shadowing: lines("shadowing"),
      prompts: r.array(o.prompts, `${path}.prompts`, (v, p) => r.string(v, p), { minLength: MIN_PROMPTS_PER_ITEM }),
    };
  }
  for (const item of catalogue.items) {
    if (!items[item.code]) r.fail(`exerciseSets.items.${item.code}`, "is missing");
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
