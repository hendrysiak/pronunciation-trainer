/**
 * The IPA phonemes Azure Pronunciation Assessment reports for en-US. Azure's
 * table also lists r-coloured vowels (ɪɹ, ɑɹ, …) and /ju/, but those are two
 * phonemes each in a result, so they are not separate entries here.
 * Source: Microsoft, "SSML phonetic alphabets", en-US table.
 */
export const AZURE_EN_US_VOWELS = [
  "i", "ɪ", "eɪ", "ɛ", "æ", "ɑ", "ɔ", "ʊ", "oʊ", "u", "ʌ",
  "aɪ", "aʊ", "ɔɪ", "ə", "ɝ", "ɚ",
] as const;

export const AZURE_EN_US_CONSONANTS = [
  "w", "j", "p", "b", "t", "d", "k", "g", "m", "n", "ŋ",
  "f", "v", "θ", "ð", "s", "z", "ʃ", "ʒ", "h", "tʃ", "dʒ", "l", "ɹ",
] as const;

export const AZURE_EN_US_PHONEMES: readonly Phoneme[] = [
  ...AZURE_EN_US_VOWELS,
  ...AZURE_EN_US_CONSONANTS,
];

export type Vowel = (typeof AZURE_EN_US_VOWELS)[number];
export type Consonant = (typeof AZURE_EN_US_CONSONANTS)[number];
export type Phoneme = Vowel | Consonant;

export const VOICED_CONSONANTS: readonly Consonant[] = [
  "w", "j", "b", "d", "g", "m", "n", "ŋ", "v", "ð", "z", "ʒ", "dʒ", "l", "ɹ",
];

/** Stress of a vowel: 0 unstressed, 1 primary, 2 secondary; null for a consonant. */
export type Stress = 0 | 1 | 2 | null;

export interface Segment {
  phoneme: Phoneme;
  stress: Stress;
}

const PHONEME_SET = new Set<string>(AZURE_EN_US_PHONEMES);
const VOWEL_SET = new Set<string>(AZURE_EN_US_VOWELS);
const STRESS_MARKS: Record<string, 1 | 2> = { "ˈ": 1, "ˌ": 2 };
// Longest symbols first, so diphthongs and affricates win over their parts.
const SYMBOLS_LONGEST_FIRST = [...AZURE_EN_US_PHONEMES].sort((a, b) => b.length - a.length);

export function isPhoneme(symbol: string): symbol is Phoneme {
  return PHONEME_SET.has(symbol);
}

export function isVowel(symbol: string): symbol is Vowel {
  return VOWEL_SET.has(symbol);
}

/**
 * Reads one word written in Azure en-US IPA as people write it (`dɪˈvɛləp`):
 * a stress mark stands before the syllable and applies to its vowel. A word
 * with a single vowel and no mark is taken as stressed. Throws on any symbol
 * outside the set. Diphthongs win over two vowels in a row (ɔɪ, not ɔ + ɪ).
 */
export function parseIpa(word: string): Segment[] {
  const segments: Segment[] = [];
  let pending: 1 | 2 | null = null;
  let i = 0;
  while (i < word.length) {
    const ch = word[i]!;
    const mark = STRESS_MARKS[ch];
    if (mark !== undefined) {
      if (pending !== null) throw new Error(`Two stress marks in a row in "${word}"`);
      pending = mark;
      i += 1;
      continue;
    }
    const symbol = SYMBOLS_LONGEST_FIRST.find((s) => word.startsWith(s, i));
    if (symbol === undefined) {
      throw new Error(`"${String.fromCodePoint(word.codePointAt(i)!)}" in "${word}" is not an Azure en-US phoneme`);
    }
    if (isVowel(symbol)) {
      segments.push({ phoneme: symbol, stress: pending ?? 0 });
      pending = null;
    } else {
      segments.push({ phoneme: symbol as Phoneme, stress: null });
    }
    i += symbol.length;
  }
  if (pending !== null) throw new Error(`A stress mark in "${word}" is not followed by a vowel`);
  return withImpliedStress(segments, word.includes("ˈ"));
}

/**
 * Reads one lexicon pronunciation: space-separated phonemes with ˈ or ˌ
 * prefixed to a stressed vowel (`d ɪ v ˈɛ l ə p`). Unmarked vowels are unstressed.
 */
export function parsePronunciation(pronunciation: string): Segment[] {
  const segments = pronunciation.split(" ").map((token): Segment => {
    const mark = STRESS_MARKS[token[0] ?? ""];
    const symbol = mark === undefined ? token : token.slice(1);
    if (!isPhoneme(symbol)) {
      throw new Error(`"${symbol}" in "${pronunciation}" is not an Azure en-US phoneme`);
    }
    if (isVowel(symbol)) return { phoneme: symbol, stress: mark ?? 0 };
    if (mark !== undefined) throw new Error(`A stress mark on consonant "${symbol}" in "${pronunciation}"`);
    return { phoneme: symbol, stress: null };
  });
  // No implied stress here: the lexicon marks stress explicitly, so an
  // unmarked vowel is unstressed even in a one-vowel weak form (`ð ə`).
  return segments;
}

function withImpliedStress(segments: Segment[], hasPrimary: boolean): Segment[] {
  if (hasPrimary) return segments;
  const vowels = segments.filter((s) => s.stress !== null);
  if (vowels.length === 1 && vowels[0]!.stress === 0) vowels[0]!.stress = 1;
  return segments;
}
