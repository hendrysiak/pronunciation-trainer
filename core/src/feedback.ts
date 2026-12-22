// Feedback on a recording: which sound to fix, the shape of Haiku's Polish tip
// about it, and links to the word in real recordings.
import { heardInstead, isWeak, type Attempt, type PhonemeScore, type WordScore } from "./attempt";
import type { Catalogue, CatalogueItem } from "./content/catalogue";
import type { Lexicon } from "./content/lexicon";
import { segmentsOf } from "./detection";
import { phonemeOpportunities } from "./detector";
import { InvalidSubmission, parseSubmissions, type AttemptSubmission } from "./records";
import { SCHEMA_VERSION } from "./session";
import { DEFAULT_THRESHOLD } from "./targets";

/** The one sound a tip is about. */
export interface SoundToFix {
  word: string;
  /** The expected phoneme, Azure en-US IPA. */
  phoneme: string;
  score: number;
  /** What Azure heard instead, when it names another sound. */
  heard: string | null;
}

/**
 * The sound worth a tip: the weakest of the item's own sounds below the
 * promotion threshold, or else the weakest sound of any kind below 60. Null
 * when neither exists, so a good recording gets no tip.
 */
export function soundToFix(attempts: readonly Attempt[], item: CatalogueItem | null, lexicon?: Lexicon): SoundToFix | null {
  const own: SoundToFix[] = [];
  const any: SoundToFix[] = [];
  const sound = (word: WordScore, p: PhonemeScore): SoundToFix => ({
    word: word.word,
    phoneme: p.phoneme,
    score: p.accuracy,
    heard: heardInstead(p)?.phoneme ?? null,
  });
  for (const word of attempts.flatMap((a) => a.words)) {
    if (word.errorType === "Omission" || word.errorType === "Insertion") continue;
    any.push(...word.phonemes.filter(isWeak).map((p) => sound(word, p)));
    const segments = item?.detector.kind === "phoneme" ? segmentsOf(word, lexicon) : null;
    if (!segments || item?.detector.kind !== "phoneme") continue;
    for (const i of phonemeOpportunities(item.detector, segments)) {
      const p = word.phonemes[i]!;
      if (p.accuracy < DEFAULT_THRESHOLD) own.push(sound(word, p));
    }
  }
  const weakest = (list: SoundToFix[]) => list.reduce<SoundToFix | null>((min, s) => (min && min.score <= s.score ? min : s), null);
  return weakest(own) ?? weakest(any);
}

/** The word in real recordings, as plain links: clips are never embedded, downloaded or cached. */
export function recordingLinks(word: string): { playPhrase: string; youGlish: string } {
  const q = encodeURIComponent(word.toLowerCase());
  return {
    playPhrase: `https://www.playphrase.me/#/search?q=${q}`,
    youGlish: `https://youglish.com/pronounce/${q}/english/us`,
  };
}

/** recording: a tip on one recording. session: a comment on a whole Targeted Practice session, with a verdict. */
export const FEEDBACK_SCOPES = ["recording", "session"] as const;
export type FeedbackScope = (typeof FEEDBACK_SCOPES)[number];

/** The body of `POST /feedback`. */
export interface FeedbackRequest {
  scope: FeedbackScope;
  /** The catalogue item being practised; null for a word that belongs to none. */
  code: string | null;
  attempts: AttemptSubmission[];
}

/** Reads `POST /feedback`. Throws InvalidSubmission. */
export function parseFeedbackRequest(body: unknown, catalogue: Catalogue): FeedbackRequest {
  if (typeof body !== "object" || body === null || Array.isArray(body)) throw new InvalidSubmission("body", "must be an object");
  const o = body as Record<string, unknown>;
  for (const key of Object.keys(o)) {
    if (!["scope", "code", "attempts"].includes(key)) throw new InvalidSubmission(`body.${key}`, "is not a known field");
  }
  if (!(FEEDBACK_SCOPES as readonly unknown[]).includes(o.scope)) {
    throw new InvalidSubmission("scope", `must be one of ${FEEDBACK_SCOPES.join(", ")}`);
  }
  const scope = o.scope as FeedbackScope;
  if (o.code !== null && !catalogue.items.some((i) => i.code === o.code)) throw new InvalidSubmission("code", "is not a catalogue code or null");
  if (scope === "session" && o.code === null) throw new InvalidSubmission("code", "is needed for a session");
  const attempts = parseSubmissions({ attempts: o.attempts });
  if (scope === "recording" && attempts.length !== 1) throw new InvalidSubmission("attempts", "must be one recording");
  return { scope, code: o.code as string | null, attempts };
}

/** Longer than any tip asked for (three sentences); more is a runaway answer. */
export const MAX_TIP_LENGTH = 900;

/** The JSON schema Haiku's answer must follow. */
export function tipSchema(scope: FeedbackScope): Record<string, unknown> {
  const session = scope === "session";
  return {
    type: "object",
    additionalProperties: false,
    required: session ? ["tip", "wentWell"] : ["tip"],
    properties: { tip: { type: "string" }, ...(session ? { wentWell: { type: "boolean" } } : {}) },
  };
}

/** Haiku's answer; null if it cannot be shown. */
export function readTip(value: unknown, scope: FeedbackScope): { tip: string; wentWell: boolean | null } | null {
  if (typeof value !== "object" || value === null) return null;
  const { tip, wentWell } = value as Record<string, unknown>;
  if (typeof tip !== "string" || tip.trim() === "" || tip.length > MAX_TIP_LENGTH) return null;
  if (scope === "recording") return { tip: tip.trim(), wentWell: null };
  return typeof wentWell === "boolean" ? { tip: tip.trim(), wentWell } : null;
}

/** One stored tip: append-only, with the prompt version that produced it. */
export interface TipRecord {
  id: string;
  learnerId: string;
  schemaVersion: typeof SCHEMA_VERSION;
  createdAt: string;
  promptVersion: number;
  model: string;
  scope: FeedbackScope;
  code: string | null;
  /** What the tip is about; null when no sound stood out. */
  sound: SoundToFix | null;
  tip: string;
  /** Claude's verdict on a session, for the indicative promotion rule; null for one recording. */
  wentWell: boolean | null;
}
