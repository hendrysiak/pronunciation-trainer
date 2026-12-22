// Catalogue detectors applied to a scored Attempt: for each catalogue item, how
// many opportunities the Attempt held and how many of them were errors.
import { heardInstead, type Attempt, type PhonemeScore, type WordScore } from "./attempt";
import type {
  Catalogue,
  CatalogueItem,
  FunctionWordDetector,
  PassageAnnotation,
  PhonemeDetector,
  Signal,
  SignalType,
  UtteranceDetector,
  WordPairDetector,
  WordStressDetector,
} from "./content/catalogue";
import { pronunciations, type Lexicon } from "./content/lexicon";
import { phonemeOpportunities, selects } from "./detector";
import { isPhoneme, isVowel, type Phoneme, type Segment } from "./phonemes";

/** One error, kept so the profile can show what was expected and what Azure heard. */
export interface ErrorExample {
  /** The word, or the two words of a pair (`find_out`), as Azure reported them. */
  text: string;
  /** The expected phoneme, weak form or feature, e.g. `i`, `tə`, `linked`. */
  expected: string;
  /** The phoneme Azure heard instead, when it names one. */
  heard: string | null;
  /** Azure's score for the expected sound or word, when there is one. */
  score: number | null;
}

/** Counts for one catalogue item. */
export interface ItemDetection {
  errors: number;
  opportunities: number;
  /** A few of the errors, latest last. */
  examples: ErrorExample[];
}

/** By catalogue code; items with no opportunity are left out. */
export type Detections = Record<string, ItemDetection>;

/** Errors kept as examples per item and Attempt, and per item and day. */
export const MAX_EXAMPLES = 3;

export interface DetectOptions {
  /** Borrows stress from the lexicon where Azure's phonemes match an entry; otherwise stress is guessed. */
  lexicon?: Lexicon;
  /** Passage annotations of the recorded text (prosodic opportunities for utterance items). */
  annotations?: readonly PassageAnnotation[];
}

/** Vowels a reduced syllable may have; any other vowel is full. */
const REDUCED_VOWELS = new Set(["ə", "ɚ", "ɪ"]);

/** Signals read from a single opportunity in a stored Attempt. */
const OWN_SIGNALS = new Set<SignalType>(["phoneme-score", "nbest-substitution", "reduced-vowel-quality", "unexpected-break"]);
/** Signals read from the whole Attempt. Others (syllable scores, durations, self-assessment, Claude) are not in a stored Attempt. */
const ATTEMPT_SIGNALS = new Set<SignalType>(["prosody-score", "fluency-score", "monotone"]);

/**
 * Runs every catalogue item's detector over one Attempt.
 *
 * Phoneme items read Azure's phoneme list for each word: in scripted mode it is
 * the expected pronunciation, so opportunities follow what the Learner was
 * asked to say. An opportunity is an error when its score is below the item's
 * `scoreBelow`, or when Azure's best NBest match is one of the item's typical
 * substitutions. Skipped and inserted words hold no opportunities.
 *
 * Indicative items are read from the signals a stored Attempt holds: a reduced
 * vowel heard as a full one, a full vowel in a weak form, an unexpected pause,
 * and the Attempt's prosody and fluency scores and Monotone flag. An item uses
 * the Attempt-wide signals only when none of its own apply, and counts no
 * opportunity when none of its signals can be read.
 */
export function detectErrors(catalogue: Catalogue, attempt: Attempt, options: DetectOptions = {}): Detections {
  const words = attempt.words
    .filter((w) => w.errorType !== "Omission" && w.errorType !== "Insertion")
    .map((score) => ({ score, segments: segmentsOf(score, options.lexicon) }));
  const detections: Detections = {};
  for (const item of catalogue.items) {
    const found = detectItem(item, words, attempt, options);
    if (found.opportunities > 0) detections[item.code] = found;
  }
  return detections;
}

interface SpokenWord {
  score: WordScore;
  /** Null when Azure gave a symbol outside its en-US set. */
  segments: Segment[] | null;
}

function detectItem(item: CatalogueItem, words: SpokenWord[], attempt: Attempt, options: DetectOptions): ItemDetection {
  const d = item.detector;
  switch (d.kind) {
    case "phoneme":
      return phonemeItem(d, words);
    case "word-stress":
      return wordStressItem(d, words, attempt);
    case "function-word":
      return functionWordItem(d, words, attempt);
    case "word-pair":
      return wordPairItem(d, words, attempt);
    case "utterance":
      return utteranceItem(d, words, attempt, options.annotations ?? []);
  }
}

class Tally implements ItemDetection {
  errors = 0;
  opportunities = 0;
  examples: ErrorExample[] = [];

  add(error: ErrorExample | null): void {
    this.opportunities++;
    if (!error) return;
    this.errors++;
    if (this.examples.length < MAX_EXAMPLES) this.examples.push(error);
  }

  result(): ItemDetection {
    return { errors: this.errors, opportunities: this.opportunities, examples: this.examples };
  }
}

function phonemeItem(d: PhonemeDetector, words: SpokenWord[]): ItemDetection {
  const tally = new Tally();
  for (const { score, segments } of words) {
    if (segments) phonemeErrors(d, score, segments).forEach((error) => tally.add(error));
  }
  return tally.result();
}

/** One entry per opportunity in the word, in order: the error, or null where the sound was fine. */
export function phonemeErrors(d: PhonemeDetector, word: WordScore, segments: readonly Segment[]): (ErrorExample | null)[] {
  return phonemeOpportunities(d, segments).map((i) => {
    const phoneme = word.phonemes[i]!;
    const heard = heardInstead(phoneme);
    const typical = d.errors.substitutions[segments[i]!.phoneme] ?? [];
    const error =
      phoneme.accuracy < d.errors.scoreBelow || (heard !== null && (typical as string[]).includes(heard.phoneme));
    return error ? { text: word.word, expected: phoneme.phoneme, heard: heard?.phoneme ?? null, score: phoneme.accuracy } : null;
  });
}

function wordStressItem(d: WordStressDetector, words: SpokenWord[], attempt: Attempt): ItemDetection {
  const tally = new Tally();
  const own = d.signals.some((s) => s.type === "reduced-vowel-quality");
  const wide = attemptSignal(d.signals, attempt);
  if (!own && wide === undefined) return tally.result();
  for (const { score, segments } of words) {
    if (!segments || segments.filter((s) => s.stress !== null).length < d.opportunities.minSyllables) continue;
    if (own) {
      const full = fullVowelForReduced(score.phonemes);
      tally.add(full ? { text: score.word, expected: full.phoneme, heard: full.heard, score: full.accuracy } : null);
    } else {
      tally.add(wide ? { text: score.word, expected: "stress", heard: null, score: score.accuracy } : null);
    }
  }
  return tally.result();
}

/** A reduced vowel (/ə/, /ɚ/) that Azure heard as a full vowel. */
function fullVowelForReduced(phonemes: PhonemeScore[]): { phoneme: string; heard: string; accuracy: number } | null {
  for (const p of phonemes) {
    if (p.phoneme !== "ə" && p.phoneme !== "ɚ") continue;
    const heard = heardInstead(p);
    if (heard && isVowel(heard.phoneme) && !REDUCED_VOWELS.has(heard.phoneme)) {
      return { phoneme: p.phoneme, heard: heard.phoneme, accuracy: p.accuracy };
    }
  }
  return null;
}

function functionWordItem(d: FunctionWordDetector, words: SpokenWord[], attempt: Attempt): ItemDetection {
  const tally = new Tally();
  const own = d.signals.some((s) => s.type === "nbest-substitution");
  const wide = attemptSignal(d.signals, attempt);
  words.forEach(({ score }, i) => {
    const word = score.word.toLowerCase();
    // Own keys only: "constructor" must not find Object.prototype's.
    if (!Object.hasOwn(d.opportunities.weakForms, word)) return;
    const weak = d.opportunities.weakForms[word]!;
    if (d.opportunities.notUtteranceFinal && i === words.length - 1) return;
    const vowels = score.phonemes.filter((p) => isVowel(p.phoneme));
    // Without NBest there is no telling which vowel was said.
    const readable = own && weak.includes("ə") && vowels.length > 0 && vowels.every((v) => v.alternatives.length > 0);
    if (readable) {
      const full = vowels
        .map((v) => ({ v, heard: heardInstead(v)?.phoneme ?? v.phoneme }))
        .find(({ heard }) => isVowel(heard) && !REDUCED_VOWELS.has(heard));
      tally.add(full ? { text: score.word, expected: weak, heard: full.heard, score: full.v.accuracy } : null);
    } else if (wide !== undefined) {
      tally.add(wide ? { text: score.word, expected: weak, heard: null, score: score.accuracy } : null);
    }
  });
  return tally.result();
}

function wordPairItem(d: WordPairDetector, words: SpokenWord[], attempt: Attempt): ItemDetection {
  const tally = new Tally();
  const own = d.signals.some((s) => s.type === "unexpected-break");
  const wide = attemptSignal(d.signals, attempt);
  if (!own && wide === undefined) return tally.result();
  for (let i = 0; i + 1 < words.length; i++) {
    const first = words[i]!;
    const second = words[i + 1]!;
    const end = first.segments?.at(-1);
    const start = second.segments?.[0];
    if (!end || !start) continue;
    const matches = d.opportunities.some(
      (rule) => rule.firstEndsWith.some((s) => selects(s, end)) && rule.secondStartsWith.some((s) => selects(s, start)),
    );
    if (!matches) continue;
    const text = `${first.score.word}_${second.score.word}`;
    const error = own ? second.score.errorType === "UnexpectedBreak" : wide;
    tally.add(error ? { text, expected: "linked", heard: null, score: null } : null);
  }
  return tally.result();
}

function utteranceItem(
  d: UtteranceDetector,
  words: SpokenWord[],
  attempt: Attempt,
  annotations: readonly PassageAnnotation[],
): ItemDetection {
  const tally = new Tally();
  const wide = attemptSignal(d.signals, attempt);
  if (wide === undefined) return tally.result();
  const { minWords, annotations: wanted = [] } = d.opportunities;
  const count = annotations.filter((a) => wanted.includes(a)).length + (minWords !== undefined && words.length >= minWords ? 1 : 0);
  const example: ErrorExample = { text: attempt.referenceText || attempt.recognizedText, expected: "prosody", heard: null, score: attempt.scores.prosody ?? attempt.scores.fluency };
  for (let n = 0; n < count; n++) tally.add(wide ? example : null);
  return tally.result();
}

/**
 * Whether the Attempt-wide signals of an item count against the Learner:
 * true if any readable one fires, false if all readable ones pass, undefined
 * when the Attempt holds none of them (e.g. no prosody score).
 */
function attemptSignal(signals: readonly Signal[], attempt: Attempt): boolean | undefined {
  let readable = false;
  for (const signal of signals) {
    if (!ATTEMPT_SIGNALS.has(signal.type)) continue;
    const fired = readSignal(signal, attempt);
    if (fired === undefined) continue;
    readable = true;
    if (fired) return true;
  }
  return readable ? false : undefined;
}

function readSignal(signal: Signal, attempt: Attempt): boolean | undefined {
  const below = signal.below ?? 60;
  switch (signal.type) {
    case "prosody-score":
      return attempt.scores.prosody === null ? undefined : attempt.scores.prosody < below;
    case "fluency-score":
      return attempt.scores.fluency < below;
    case "monotone":
      return attempt.words.some((w) => w.errorType === "Monotone");
    default:
      return undefined;
  }
}

/**
 * The word's phonemes as segments. Azure gives no stress, so it is borrowed
 * from a lexicon pronunciation with the same phonemes, or else guessed: the
 * only vowel of a word is stressed, /ə/ and /ɚ/ are unstressed, any other vowel
 * counts as stressed. Only indicative rules (aspiration) depend on it.
 */
export function segmentsOf(word: WordScore, lexicon?: Lexicon): Segment[] | null {
  const raw = word.phonemes.map((p) => p.phoneme);
  if (raw.length === 0 || !raw.every(isPhoneme)) return null;
  const symbols = raw as Phoneme[];
  if (lexicon) {
    const same = pronunciations(lexicon, word.word).find(
      (variant) => variant.length === symbols.length && variant.every((s, i) => s.phoneme === symbols[i]),
    );
    if (same) return same;
  }
  const vowels = symbols.filter(isVowel).length;
  return symbols.map((phoneme): Segment => {
    if (!isVowel(phoneme)) return { phoneme, stress: null };
    if (vowels === 1) return { phoneme, stress: 1 };
    return { phoneme, stress: phoneme === "ə" || phoneme === "ɚ" ? 0 : 1 };
  });
}

/** Detections of several Attempts added up, keeping the latest examples. */
export function addDetections(list: readonly Detections[]): Detections {
  const sum: Detections = {};
  for (const detections of list) {
    for (const [code, d] of Object.entries(detections)) {
      const into = (sum[code] ??= { errors: 0, opportunities: 0, examples: [] });
      into.errors += d.errors;
      into.opportunities += d.opportunities;
      into.examples = [...into.examples, ...d.examples].slice(-MAX_EXAMPLES);
    }
  }
  return sum;
}
