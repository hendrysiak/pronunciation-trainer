import { parseIpa, type Segment } from "../phonemes";
import type { Catalogue } from "./catalogue";
import { pronunciations, wordsOf, type Lexicon } from "./lexicon";
import type { WordList } from "./word-list";

/**
 * Checks that the lexicon covers the content: every Word List word, every word
 * of every catalogue example and minimal pair, and every weak form. Where the
 * content gives IPA, it must equal one of the lexicon's pronunciations of that
 * word, phoneme for phoneme, with primary stress on the same vowel. Returns the
 * problems found; an empty list means the content and the lexicon agree.
 */
export function checkLexiconCoverage(lexicon: Lexicon, catalogue: Catalogue, wordList: WordList): string[] {
  const problems: string[] = [];
  const check = (path: string, text: string, ipa?: string): void => {
    const words = wordsOf(text);
    const transcriptions = ipa?.split(" ");
    if (transcriptions && transcriptions.length !== words.length) {
      problems.push(`${path}: "${text}" has ${words.length} words but its IPA has ${transcriptions.length}`);
      return;
    }
    words.forEach((word, i) => {
      const problem = compareWithLexicon(lexicon, word, transcriptions?.[i]);
      if (problem) problems.push(`${path}: ${problem}`);
    });
  };

  for (const item of catalogue.items) {
    const at = `catalogue ${item.code}`;
    item.minimalPairs.forEach((pair, i) => {
      check(`${at} minimalPairs[${i}].a`, pair.a.word, pair.a.ipa);
      check(`${at} minimalPairs[${i}].b`, pair.b.word, pair.b.ipa);
    });
    item.examples.forEach((example, i) => check(`${at} examples[${i}]`, example.text, example.ipa));
    if (item.detector.kind === "function-word") {
      for (const [word, weak] of Object.entries(item.detector.opportunities.weakForms)) {
        check(`${at} weakForms.${word}`, word, weak);
      }
    }
  }
  for (const entry of wordList.words) {
    check(`wordList ${entry.word}`, entry.word, entry.ipa);
    entry.alternatives?.forEach((alt, i) => check(`wordList ${entry.word} alternatives[${i}]`, entry.word, alt));
  }
  return problems;
}

/** Null when the lexicon has the word (and, if given, this IPA for it); otherwise what is wrong. */
export function compareWithLexicon(lexicon: Lexicon, word: string, ipa?: string): string | null {
  const variants = pronunciations(lexicon, word);
  if (variants.length === 0) return `"${word}" is not in the lexicon`;
  if (ipa === undefined) return null;
  let given: Segment[];
  try {
    given = parseIpa(ipa);
  } catch (e) {
    return (e as Error).message;
  }
  const sounds = (s: readonly Segment[]) => s.map((x) => x.phoneme).join(" ");
  const samePhonemes = variants.filter((v) => sounds(v) === sounds(given));
  const shown = () => (lexicon.entries.get(word.toLowerCase()) ?? []).join(" | ");
  if (samePhonemes.length === 0) {
    return `/${ipa}/ matches no lexicon pronunciation of "${word}" (lexicon: ${shown()})`;
  }
  const vowels = given.filter((s) => s.stress !== null).length;
  if (vowels > 1) {
    const primary = given.findIndex((s) => s.stress === 1);
    if (primary === -1) return `/${ipa}/ for "${word}" has more than one syllable but no primary stress mark`;
    if (!samePhonemes.some((v) => v[primary]?.stress === 1)) {
      return `/${ipa}/ puts primary stress on another vowel than the lexicon for "${word}" (lexicon: ${shown()})`;
    }
  }
  return null;
}
