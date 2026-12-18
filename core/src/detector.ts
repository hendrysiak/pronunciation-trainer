import type { PhonemeDetector, PhonemeRule, Selector } from "./content/catalogue";
import { VOICED_CONSONANTS, type Segment } from "./phonemes";

const VOICED = new Set<string>(VOICED_CONSONANTS);

/**
 * Positions in one word's pronunciation that are opportunities for a phoneme
 * detector: the target phoneme in the context one of its rules asks for.
 * Word boundaries count as `#`; a word's neighbours are not looked at.
 */
export function phonemeOpportunities(detector: PhonemeDetector, word: readonly Segment[]): number[] {
  const positions: number[] = [];
  word.forEach((_, i) => {
    if (detector.opportunities.some((rule) => ruleMatches(rule, word, i))) positions.push(i);
  });
  return positions;
}

function ruleMatches(rule: PhonemeRule, word: readonly Segment[], i: number): boolean {
  const segment = word[i]!;
  if (!rule.phonemes.includes(segment.phoneme)) return false;
  if (rule.stress === "stressed" && !(segment.stress === 1 || segment.stress === 2)) return false;
  if (rule.stress === "unstressed" && segment.stress !== 0) return false;
  const next = word[i + 1];
  const previous = word[i - 1];
  if (rule.before && !rule.before.some((s) => selects(s, next))) return false;
  if (rule.notBefore?.some((s) => selects(s, next))) return false;
  if (rule.after && !rule.after.some((s) => selects(s, previous))) return false;
  if (rule.notAfter?.some((s) => selects(s, previous))) return false;
  return true;
}

/** Whether a selector picks a neighbouring segment; `undefined` is the word boundary. */
export function selects(selector: Selector, segment: Segment | undefined): boolean {
  if (selector === "#") return segment === undefined;
  if (segment === undefined) return false;
  const vowel = segment.stress !== null;
  switch (selector) {
    case "vowel":
      return vowel;
    case "stressed-vowel":
      return segment.stress === 1 || segment.stress === 2;
    case "unstressed-vowel":
      return segment.stress === 0;
    case "consonant":
      return !vowel;
    case "voiced-consonant":
      return !vowel && VOICED.has(segment.phoneme);
    case "voiceless-consonant":
      return !vowel && !VOICED.has(segment.phoneme);
    default:
      return segment.phoneme === selector;
  }
}
