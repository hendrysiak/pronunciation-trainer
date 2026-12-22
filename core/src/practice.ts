// Targeted Practice on the first Exercise Ladder rung: minimal-pair cards for
// an active Target, scored by the Target's own phonemes. A session's result
// moves the Target up the ladder (targets.ts); its Attempts never feed the
// Error Profile.
import type { Attempt } from "./attempt";
import { catalogueItem, type Catalogue, type CatalogueItem, type Transcribed } from "./content/catalogue";
import type { ExerciseSets } from "./content/exercise-sets";
import type { Lexicon } from "./content/lexicon";
import { addDetections, detectErrors, segmentsOf } from "./detection";
import { phonemeOpportunities } from "./detector";
import { InvalidSubmission, parseSubmissions, type AttemptSubmission } from "./records";
import { SELF_ASSESSMENTS, type Rung, type SelfAssessment, type TargetSession } from "./targets";

/** Cards in one practice session; each card is one recording, plus any repeats. */
export const CARDS_PER_SESSION = 8;

/** One card: a minimal pair read as one recording (a, then b), or a phrase where an item has no pairs. */
export type PracticeCard =
  | { kind: "pair"; a: Transcribed; b: Transcribed }
  | { kind: "phrase"; text: string; ipa?: string };

/**
 * Every card for a catalogue item: the exercise set's pairs, then the
 * catalogue's own pairs not already in it; for an item without any pair, the
 * catalogue's examples (not the counter-examples) as phrases.
 */
export function practiceCards(catalogue: Catalogue, sets: ExerciseSets, code: string): PracticeCard[] {
  const item = catalogueItem(catalogue, code);
  const pairs = [...(sets.items[code]?.minimalPairs ?? [])];
  const key = (a: string, b: string) => `${a.toLowerCase()}/${b.toLowerCase()}`;
  const seen = new Set(pairs.map((p) => key(p.a.word, p.b.word)));
  for (const p of item.minimalPairs) {
    if (!seen.has(key(p.a.word, p.b.word))) pairs.push(p);
  }
  if (pairs.length > 0) return pairs.map((p) => ({ kind: "pair", a: p.a, b: p.b }));
  return item.examples
    .filter((e) => !e.counterExample)
    .map((e) => ({ kind: "phrase", text: e.text, ...(e.ipa === undefined ? {} : { ipa: e.ipa }) }));
}

/**
 * The cards of one session: CARDS_PER_SESSION of them (fewer if the item has
 * fewer), starting where the previous session stopped, so sessions go round
 * the whole set.
 */
export function sessionCards(cards: readonly PracticeCard[], sessionsDone: number): PracticeCard[] {
  if (cards.length === 0) return [];
  const count = Math.min(CARDS_PER_SESSION, cards.length);
  const start = (sessionsDone * count) % cards.length;
  return Array.from({ length: count }, (_, i) => cards[(start + i) % cards.length]!);
}

/** What the Learner reads aloud for a card, which is also Azure's reference text. */
export function cardText(card: PracticeCard): string {
  return card.kind === "pair" ? `${card.a.word} ${card.b.word}` : card.text.replace(/[A-Z]{2,}/g, (w) => w.toLowerCase());
}

/**
 * The average accuracy of the item's phonemes over the Attempts, rounded: the
 * session's "average phoneme score" for promotion. Null when the Attempts hold
 * none of them, or the item is not phoneme-based (its sessions are judged by
 * the indicative rule).
 */
export function targetScore(item: CatalogueItem, attempts: readonly Attempt[], lexicon?: Lexicon | undefined): number | null {
  if (item.detector.kind !== "phoneme") return null;
  const detector = item.detector;
  const scores: number[] = [];
  for (const attempt of attempts) {
    for (const word of attempt.words) {
      if (word.errorType === "Omission" || word.errorType === "Insertion") continue;
      const segments = segmentsOf(word, lexicon);
      if (!segments) continue;
      for (const i of phonemeOpportunities(detector, segments)) scores.push(word.phonemes[i]!.accuracy);
    }
  }
  if (scores.length === 0) return null;
  return Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
}

/**
 * The supporting indicator of the indicative rule: the item's detector found
 * opportunities in the session and at most (100 − threshold)% of them were
 * errors, e.g. at most 20% at the default threshold of 80.
 */
export function indicatorSupports(
  catalogue: Catalogue,
  code: string,
  submissions: readonly AttemptSubmission[],
  threshold: number,
  lexicon?: Lexicon | undefined,
): boolean {
  const found = addDetections(
    submissions.map((s) => detectErrors(catalogue, s.attempt, {
      ...(lexicon ? { lexicon } : {}),
      ...(s.annotations ? { annotations: s.annotations } : {}),
    })),
  )[code];
  if (!found || found.opportunities === 0) return false;
  return (found.errors / found.opportunities) * 100 <= 100 - threshold;
}

/** The body of `POST /practice`: one finished session of one active Target. */
export interface PracticeSubmission {
  /** Chosen by the app; a resent session is counted once and its Attempts stored once. */
  sessionId: string;
  code: string;
  attempts: AttemptSubmission[];
  /** Asked after an indicative session; null when not asked or skipped. */
  selfAssessment: SelfAssessment | null;
  /** Whether Claude's comment on the session agreed it went well; null without a comment. */
  claudeAgrees: boolean | null;
}

/** Short enough that `<sessionId>-<n>` fits a record id. */
const SESSION_ID = /^[a-z0-9][a-z0-9-]{7,47}$/;

/** Reads `POST /practice`; every Attempt must be Targeted Practice. Throws InvalidSubmission. */
export function parsePracticeSubmission(body: unknown, catalogue: Catalogue): PracticeSubmission {
  if (typeof body !== "object" || body === null || Array.isArray(body)) throw new InvalidSubmission("body", "must be an object");
  const o = body as Record<string, unknown>;
  for (const key of Object.keys(o)) {
    if (!["sessionId", "code", "attempts", "selfAssessment", "claudeAgrees"].includes(key)) {
      throw new InvalidSubmission(`body.${key}`, "is not a known field");
    }
  }
  if (typeof o.sessionId !== "string" || !SESSION_ID.test(o.sessionId)) {
    throw new InvalidSubmission("sessionId", "must be 8–48 lowercase letters, digits or dashes");
  }
  if (typeof o.code !== "string" || !catalogue.items.some((i) => i.code === o.code)) {
    throw new InvalidSubmission("code", "is not a catalogue code");
  }
  const attempts = parseSubmissions({ attempts: o.attempts });
  attempts.forEach((a, i) => {
    if (a.activity !== "targeted-practice") throw new InvalidSubmission(`attempts[${i}].activity`, 'must be "targeted-practice"');
  });
  const selfAssessment = o.selfAssessment ?? null;
  if (selfAssessment !== null && !(SELF_ASSESSMENTS as readonly unknown[]).includes(selfAssessment)) {
    throw new InvalidSubmission("selfAssessment", `must be one of ${SELF_ASSESSMENTS.join(", ")} or null`);
  }
  const claudeAgrees = o.claudeAgrees ?? null;
  if (claudeAgrees !== null && typeof claudeAgrees !== "boolean") throw new InvalidSubmission("claudeAgrees", "must be true, false or null");
  return { sessionId: o.sessionId, code: o.code, attempts, selfAssessment: selfAssessment as SelfAssessment | null, claudeAgrees };
}

/**
 * A session's result for its Target. A hard item passes when its average
 * phoneme score reaches the threshold. An indicative item passes on the
 * indicative rule (spec story 37): "good" self-assessment, an agreeing Claude
 * comment and a supporting indicator, all three.
 */
export function scoreSession(
  catalogue: Catalogue,
  submission: PracticeSubmission,
  options: { rung: Rung; threshold: number; lexicon?: Lexicon | undefined; now: Date },
): TargetSession {
  const item = catalogueItem(catalogue, submission.code);
  const score = targetScore(item, submission.attempts.map((s) => s.attempt), options.lexicon);
  const base = { id: submission.sessionId, at: options.now.toISOString(), rung: options.rung, score };
  if (item.measure === "hard") return { ...base, passed: score !== null && score >= options.threshold };
  const indicator = indicatorSupports(catalogue, item.code, submission.attempts, options.threshold, options.lexicon);
  const { selfAssessment, claudeAgrees } = submission;
  return {
    ...base,
    indicative: { selfAssessment, claudeAgrees, indicator },
    passed: selfAssessment === "good" && claudeAgrees === true && indicator,
  };
}
