// Result interpretation: a raw Azure Pronunciation Assessment result becomes an Attempt.
// Shape: https://learn.microsoft.com/en-us/azure/ai-services/speech-service/how-to-pronunciation-assessment
import { SCHEMA_VERSION } from "./session";

/** A phoneme scored below this is weak (spec: error threshold 60). */
export const WEAK_PHONEME_SCORE = 60;

export interface PhonemeAlternative {
  /** Azure en-US IPA symbol. */
  phoneme: string;
  score: number;
}

export interface PhonemeScore {
  /** The expected phoneme, Azure en-US IPA. */
  phoneme: string;
  accuracy: number;
  /** Azure's NBest phonemes: what the sound was closest to, best first. */
  alternatives: PhonemeAlternative[];
}

export type WordErrorType =
  | "None"
  | "Omission"
  | "Insertion"
  | "Mispronunciation"
  | "UnexpectedBreak"
  | "MissingBreak"
  | "Monotone";

export interface WordScore {
  word: string;
  accuracy: number;
  errorType: WordErrorType;
  /** Empty for an omitted word. */
  phonemes: PhonemeScore[];
}

export interface AttemptScores {
  pronunciation: number;
  accuracy: number;
  fluency: number;
  /** Only with a reference text. */
  completeness: number | null;
  /** Only with prosody assessment on (en-US). */
  prosody: number | null;
}

/** One scored recording. Never holds audio. */
export interface Attempt {
  schemaVersion: typeof SCHEMA_VERSION;
  referenceText: string;
  recognizedText: string;
  scores: AttemptScores;
  words: WordScore[];
}

export type ScoringFailure =
  /** Azure heard no speech. */
  | "no_speech"
  /** Azure heard speech, but none of the reference. */
  | "other_words"
  /** Azure reported that recognition failed. */
  | "failed"
  /** The result is not a pronunciation assessment we can read. */
  | "malformed";

/** A recording that did not produce a score. Never shown as a result. */
export class ScoringError extends Error {
  constructor(
    readonly reason: ScoringFailure,
    message: string = reason,
    /** What Azure heard, for `other_words`. */
    readonly heard: string = "",
  ) {
    super(message);
    this.name = "ScoringError";
  }
}

const NO_SPEECH = new Set(["NoMatch", "InitialSilenceTimeout", "BabbleTimeout"]);
const ERROR_TYPES = new Set<string>([
  "None",
  "Omission",
  "Insertion",
  "Mispronunciation",
  "UnexpectedBreak",
  "MissingBreak",
  "Monotone",
]);

/**
 * Reads Azure's JSON result (`SpeechServiceResponse_JsonResult`) for a scripted
 * recording of `referenceText`. Throws a ScoringError for anything that is not
 * a usable score, so a failed scoring can never pass for a result.
 */
export function attemptFromAzure(raw: unknown, referenceText: string): Attempt {
  const result = record(raw);
  if (!result) throw new ScoringError("malformed", "Not a JSON object");

  const status = result.RecognitionStatus;
  if (typeof status === "string" && NO_SPEECH.has(status)) throw new ScoringError("no_speech");
  if (status !== 0 && status !== "Success") throw new ScoringError("failed", `Status ${String(status)}`);

  const best = Array.isArray(result.NBest) ? record(result.NBest[0]) : null;
  const assessment = record(best?.PronunciationAssessment);
  if (!best || !assessment || !Array.isArray(best.Words)) {
    throw new ScoringError("malformed", "No pronunciation assessment in the result");
  }

  const words = best.Words.map(readWord);
  const spoken = words.filter((w) => w.errorType !== "Omission" && w.errorType !== "Insertion");
  const recognizedText = str(result.DisplayText) ?? str(best.Display) ?? "";
  if (spoken.length === 0) {
    const others = words.filter((w) => w.errorType === "Insertion").map((w) => w.word);
    if (others.length === 0) throw new ScoringError("no_speech", "None of the sentence was recognised");
    throw new ScoringError("other_words", "Only other words were recognised", recognizedText || others.join(" "));
  }

  return {
    schemaVersion: SCHEMA_VERSION,
    referenceText,
    recognizedText,
    scores: {
      pronunciation: score(assessment.PronScore, "PronScore"),
      accuracy: score(assessment.AccuracyScore, "AccuracyScore"),
      fluency: score(assessment.FluencyScore, "FluencyScore"),
      completeness: optionalScore(assessment.CompletenessScore),
      prosody: optionalScore(assessment.ProsodyScore),
    },
    words,
  };
}

/** Is this phoneme weak enough to highlight? */
export function isWeak(phoneme: PhonemeScore): boolean {
  return phoneme.accuracy < WEAK_PHONEME_SCORE;
}

/** Every weak phoneme of the Attempt with its word, in reading order. */
export function weakPhonemes(attempt: Attempt): { word: WordScore; phoneme: PhonemeScore }[] {
  return attempt.words.flatMap((word) =>
    word.phonemes.filter(isWeak).map((phoneme) => ({ word, phoneme })),
  );
}

/**
 * The sound Azure heard in place of the expected one: its best NBest match,
 * if that is a different phoneme. Null when the expected sound was still a
 * best match, also in a tie (Azure often scores two phonemes 100), or there
 * are no alternatives.
 */
export function heardInstead(phoneme: PhonemeScore): PhonemeAlternative | null {
  const top = phoneme.alternatives[0];
  if (!top) return null;
  const expected = phoneme.alternatives.find((alt) => alt.phoneme === phoneme.phoneme);
  if (expected && expected.score >= top.score) return null;
  return top;
}

function readWord(raw: unknown): WordScore {
  const word = record(raw);
  const assessment = record(word?.PronunciationAssessment);
  const text = str(word?.Word);
  if (!word || !assessment || text === null) throw new ScoringError("malformed", "Unreadable word");
  const errorType = str(assessment.ErrorType) ?? "None";
  if (!ERROR_TYPES.has(errorType)) throw new ScoringError("malformed", `Unknown error type ${errorType}`);
  // A skipped or extra word can come without a score of its own.
  const miscue = errorType === "Omission" || errorType === "Insertion";
  return {
    word: text,
    accuracy: miscue
      ? (optionalScore(assessment.AccuracyScore) ?? 0)
      : score(assessment.AccuracyScore, "word AccuracyScore"),
    errorType: errorType as WordErrorType,
    phonemes: Array.isArray(word.Phonemes) ? word.Phonemes.map(readPhoneme) : [],
  };
}

function readPhoneme(raw: unknown): PhonemeScore {
  const phoneme = record(raw);
  const assessment = record(phoneme?.PronunciationAssessment);
  const symbol = str(phoneme?.Phoneme);
  if (!phoneme || !assessment || !symbol) throw new ScoringError("malformed", "Unreadable phoneme");
  const nbest = Array.isArray(assessment.NBestPhonemes) ? assessment.NBestPhonemes : [];
  return {
    phoneme: symbol,
    accuracy: score(assessment.AccuracyScore, "phoneme AccuracyScore"),
    alternatives: nbest
      .map(record)
      .flatMap((alt) => {
        const p = str(alt?.Phoneme);
        const s = optionalScore(alt?.Score);
        return p && s !== null ? [{ phoneme: p, score: s }] : [];
      })
      .sort((a, b) => b.score - a.score),
  };
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function str(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function optionalScore(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100 ? value : null;
}

function score(value: unknown, name: string): number {
  const s = optionalScore(value);
  if (s === null) throw new ScoringError("malformed", `Missing or invalid ${name}`);
  return s;
}
