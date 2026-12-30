// Whether a minimal pair was said as two different words. Azure scores each
// word against its own reference, and an item's detector reads only its own
// phonemes, so "bad bad" for "bad bed" can score high; only the two words
// side by side show it.
import { heardInstead, type Attempt, type WordScore } from "./attempt";
import type { CatalogueItem, MinimalPair } from "./content/catalogue";
import type { ExerciseSets } from "./content/exercise-sets";
import { wordsOf, type Lexicon } from "./content/lexicon";
import { segmentsOf } from "./detection";
import { phonemeOpportunities } from "./detector";

/** A word of a pair that was not said as itself. */
export interface MissedWord {
  word: string;
  /** The other word of the pair, when that was heard in its place; null when the word was not heard at all. */
  heardAs: string | null;
}

/** Words that differ in more sounds than this ("photo", "photography") are not told apart by one sound. */
const MAX_CONTRAST = 2;

/** Every pair an item practises: the exercise set's and the catalogue's own. */
export function pairsOf(item: CatalogueItem, sets: ExerciseSets): MinimalPair[] {
  return [...(sets.items[item.code]?.minimalPairs ?? []), ...item.minimalPairs];
}

/**
 * The words of a pair that a recording got wrong; none when it was no
 * recording of one of `pairs`. A word was said as the other one when Azure
 * recognised the other one twice, or when its best match for the sound that
 * tells the two apart is the other word's sound. A tie does not count.
 */
export function missedWords(item: CatalogueItem, pairs: readonly MinimalPair[], attempt: Attempt, lexicon?: Lexicon | undefined): MissedWord[] {
  const reference = attempt.referenceText.toLowerCase();
  const pair = pairs.find((p) => `${p.a.word} ${p.b.word}`.toLowerCase() === reference);
  if (!pair) return [];
  const names = [pair.a.word, pair.b.word] as const;
  const spoken = names.map((name) =>
    attempt.words.find((w) => sameWord(w.word, name) && w.errorType !== "Omission" && w.errorType !== "Insertion"),
  );
  const recognised = wordsOf(attempt.recognizedText);
  const times = names.map((name) =>
    Math.max(
      recognised.filter((w) => sameWord(w, name)).length,
      attempt.words.filter((w) => sameWord(w.word, name) && w.errorType !== "Omission").length,
    ),
  );

  const missed: MissedWord[] = [];
  const swapped = heardAsOther(item, spoken[0], spoken[1], lexicon);
  names.forEach((word, i) => {
    const other = 1 - i;
    const otherTwice = times[other]! >= 2 && !recognised.some((w) => sameWord(w, word));
    if (otherTwice || swapped[i]) missed.push({ word, heardAs: names[other]! });
    else if (!spoken[i]) missed.push({ word, heardAs: null });
  });
  return missed;
}

const sameWord = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** For each word of the pair, whether the sound that tells it from the other was heard as the other's. */
function heardAsOther(item: CatalogueItem, a: WordScore | undefined, b: WordScore | undefined, lexicon?: Lexicon | undefined): [boolean, boolean] {
  const result: [boolean, boolean] = [false, false];
  const first = a && segmentsOf(a, lexicon);
  const second = b && segmentsOf(b, lexicon);
  if (item.detector.kind !== "phoneme" || !first || !second) return result;

  const same = (i: number, j: number) => first[i]?.phoneme === second[j]?.phoneme;
  const shorter = Math.min(first.length, second.length);
  let start = 0;
  while (start < shorter && same(start, start)) start++;
  let end = 0;
  while (end < shorter - start && same(first.length - 1 - end, second.length - 1 - end)) end++;
  const lengths = [first.length - start - end, second.length - start - end] as const;
  if (Math.min(...lengths) < 1 || Math.max(...lengths) > MAX_CONTRAST) return result;

  // Only the item's own sound: "dog" and "dock" also differ in a vowel many Americans merge.
  const own = [phonemeOpportunities(item.detector, first), phonemeOpportunities(item.detector, second)] as const;
  const compared = lengths[0] === lengths[1] ? lengths[0] : 1;
  for (let i = start; i < start + compared; i++) {
    if (same(i, i) || !(own[0].includes(i) || own[1].includes(i))) continue;
    if (heardInstead(a.phonemes[i]!)?.phoneme === second[i]!.phoneme) result[0] = true;
    if (heardInstead(b.phonemes[i]!)?.phoneme === first[i]!.phoneme) result[1] = true;
  }
  return result;
}
