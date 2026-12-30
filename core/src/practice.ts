// Targeted Practice: what an active Target practises on each Exercise Ladder
// rung, scored by the Target's own phonemes. A session's result moves the
// Target up the ladder (targets.ts); its Attempts never feed the Error Profile.
import type { Attempt } from "./attempt";
import { catalogueItem, type Catalogue, type CatalogueItem, type MinimalPair, type Transcribed } from "./content/catalogue";
import type { ExerciseSets } from "./content/exercise-sets";
import type { Lexicon } from "./content/lexicon";
import type { Annotation } from "./content/passage";
import { addDetections, detectErrors, segmentsOf } from "./detection";
import { phonemeOpportunities } from "./detector";
import { missedWords, pairsOf } from "./pair-check";
import { InvalidSubmission, parseSubmissions, type Activity, type AttemptSubmission } from "./records";
import {
  EXERCISE_LADDER,
  recordSession,
  SELF_ASSESSMENTS,
  thresholdFor,
  type Promotion,
  type Rung,
  type SelfAssessment,
  type Settings,
  type Targets,
  type TargetSession,
} from "./targets";

/** Cards in one practice session of minimal pairs; each card is one recording, plus any repeats. */
export const CARDS_PER_SESSION = 8;

/** Cards (or, on the last rung, prompts) in one practice session on a rung. Sentences and answers hold more of the item than a pair does. */
export const SESSION_CARDS: Readonly<Record<Rung, number>> = {
  "minimal-pairs": CARDS_PER_SESSION,
  "reading-aloud": 6,
  shadowing: 6,
  "free-response": 2,
};

/** Free response stops by itself after this many seconds. */
export const RESPONSE_SECONDS = 60;

/** One card, read as one recording. */
export type PracticeCard =
  /** A minimal pair: a, then b. */
  | { kind: "pair"; a: Transcribed; b: Transcribed }
  /** A sentence to read aloud, or a phrase or word where there is no pair. */
  | { kind: "phrase"; text: string; ipa?: string; annotations?: Annotation[] }
  /** A line to say along with the model voice or right after it. */
  | { kind: "shadow"; text: string; annotations?: Annotation[] };

/**
 * Every card for a catalogue item on a rung. Minimal pairs: the exercise set's
 * pairs, then the catalogue's own pairs not already in it; for an item without
 * any pair, the catalogue's examples (not the counter-examples) as phrases.
 * Free response has prompts instead of cards (`sets.items[code].prompts`).
 */
export function practiceCards(catalogue: Catalogue, sets: ExerciseSets, code: string, rung: Rung = "minimal-pairs"): PracticeCard[] {
  const set = sets.items[code];
  switch (rung) {
    case "minimal-pairs":
      return pairCards(catalogueItem(catalogue, code), set?.minimalPairs ?? []);
    case "reading-aloud":
      return (set?.sentences ?? []).map(({ text, annotations }) => ({ kind: "phrase", text, annotations }));
    case "shadowing":
      return (set?.shadowing ?? []).map(({ text, annotations }) => ({ kind: "shadow", text, annotations }));
    case "free-response":
      return [];
  }
}

function pairCards(item: CatalogueItem, own: readonly MinimalPair[]): PracticeCard[] {
  const pairs = [...own];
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
 * The cards or prompts of one session: `count` of them (fewer if the item has
 * fewer), starting where the previous session stopped, so sessions go round
 * the whole set.
 */
export function sessionCards<T>(cards: readonly T[], sessionsDone: number, count: number = CARDS_PER_SESSION): T[] {
  if (cards.length === 0) return [];
  const size = Math.min(count, cards.length);
  const start = (sessionsDone * size) % cards.length;
  return Array.from({ length: size }, (_, i) => cards[(start + i) % cards.length]!);
}

/**
 * A practice recording as it is sent, with the prosodic annotations its
 * detector needs: those of the card, or, for an item found only through
 * annotations (sentence stress, pitch range), one on every recording. All
 * practice of such an item is a chance for it, and without one its session
 * would have nothing to support it and could never pass.
 */
export function practiceSubmission(
  item: CatalogueItem | null,
  scored: { attempt: Attempt; audioSeconds: number },
  annotations: readonly Annotation[] = [],
): AttemptSubmission {
  const wanted = item?.detector.kind === "utterance" ? (item.detector.opportunities.annotations ?? []) : [];
  const types = annotations.length > 0 ? annotations.map((a) => a.type) : wanted.slice(0, 1);
  return {
    activity: "targeted-practice",
    audioSeconds: scored.audioSeconds,
    attempt: scored.attempt,
    ...(types.length > 0 ? { annotations: types } : {}),
  };
}

/** What the Learner reads aloud for a card, which is also Azure's reference text. */
export function cardText(card: PracticeCard): string {
  return card.kind === "pair" ? `${card.a.word} ${card.b.word}` : card.text.replace(/[A-Z]{2,}/g, (w) => w.toLowerCase());
}

/**
 * The average accuracy of the item's phonemes over the Attempts, rounded: the
 * session's "average phoneme score" for promotion. Null when the Attempts hold
 * none of them, or the item is not phoneme-based (its sessions are judged by
 * the indicative rule). A recording of one of `pairs` with a word said as the
 * other one has 0 for that word.
 */
export function targetScore(
  item: CatalogueItem,
  attempts: readonly Attempt[],
  lexicon?: Lexicon | undefined,
  pairs: readonly MinimalPair[] = [],
): number | null {
  const scores = targetSounds(item, attempts, lexicon, pairs);
  return scores.length === 0 ? null : average(sum(scores), scores.length);
}

/**
 * The score shown for one card or answer: the item's own sounds (null when
 * none was said). An item without sounds of its own (stress, linking, rhythm)
 * has Azure's overall pronunciation score, which takes in fluency and prosody,
 * as a hint; a word that trains no item has its accuracy.
 */
export function cardScore(
  item: CatalogueItem | null,
  attempts: readonly Attempt[],
  lexicon?: Lexicon | undefined,
  pairs: readonly MinimalPair[] = [],
): number | null {
  if (item?.detector.kind === "phoneme") return targetScore(item, attempts, lexicon, pairs);
  if (attempts.length === 0) return null;
  return average(sum(attempts.map(({ scores }) => (item ? scores.pronunciation : scores.accuracy))), attempts.length);
}

const sum = (numbers: readonly number[]) => numbers.reduce((a, b) => a + b, 0);
const average = (total: number, count: number) => Math.round(total / count);

/**
 * The part of a recording to score as usual, and how many words of a pair were
 * said as the other one. A pair with a word that was not heard has nothing to
 * score: half of it says nothing about the contrast.
 */
function splitMissed(item: CatalogueItem, pairs: readonly MinimalPair[], attempt: Attempt, lexicon?: Lexicon | undefined): { rest: Attempt; confused: number } {
  const missed = missedWords(item, pairs, attempt, lexicon);
  if (missed.length === 0) return { rest: attempt, confused: 0 };
  if (missed.some((m) => m.heardAs === null)) return { rest: { ...attempt, words: [] }, confused: 0 };
  const words = new Set(missed.map((m) => m.word.toLowerCase()));
  return { rest: { ...attempt, words: attempt.words.filter((w) => !words.has(w.word.toLowerCase())) }, confused: missed.length };
}

/** The accuracy of each of the item's phonemes in the Attempts, and 0 for each confused word of a pair; none for an item that is not phoneme-based. */
function targetSounds(item: CatalogueItem, attempts: readonly Attempt[], lexicon: Lexicon | undefined, pairs: readonly MinimalPair[]): number[] {
  if (item.detector.kind !== "phoneme") return [];
  const detector = item.detector;
  const scores: number[] = [];
  for (const attempt of attempts) {
    const { rest, confused } = splitMissed(item, pairs, attempt, lexicon);
    for (let i = 0; i < confused; i++) scores.push(0);
    for (const word of rest.words) {
      if (word.errorType === "Omission" || word.errorType === "Insertion") continue;
      const segments = segmentsOf(word, lexicon);
      if (!segments) continue;
      for (const i of phonemeOpportunities(detector, segments)) scores.push(word.phonemes[i]!.accuracy);
    }
  }
  return scores;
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
  sets: ExerciseSets,
  lexicon?: Lexicon | undefined,
): boolean {
  return supports(itemCounts(catalogue, sets, code, submissions, lexicon), threshold);
}

interface Counts {
  errors: number;
  opportunities: number;
}

/** The item's errors and opportunities in practice recordings; each confused word of a pair is one error. */
export function itemCounts(
  catalogue: Catalogue,
  sets: ExerciseSets,
  code: string,
  submissions: readonly AttemptSubmission[],
  lexicon?: Lexicon | undefined,
): Counts {
  const item = catalogueItem(catalogue, code);
  const pairs = pairsOf(item, sets);
  let confused = 0;
  const found = addDetections(
    submissions.map((s) => {
      const split = splitMissed(item, pairs, s.attempt, lexicon);
      confused += split.confused;
      return detectErrors(catalogue, split.rest, {
        ...(lexicon ? { lexicon } : {}),
        ...(s.annotations ? { annotations: s.annotations } : {}),
      });
    }),
  )[code];
  return { errors: (found?.errors ?? 0) + confused, opportunities: (found?.opportunities ?? 0) + confused };
}

export function supports({ errors, opportunities }: Counts, threshold: number): boolean {
  return opportunities > 0 && (errors / opportunities) * 100 <= 100 - threshold;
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
  const o = fields(body, ["sessionId", "code", "attempts", "selfAssessment", "claudeAgrees"]);
  return { sessionId: idOf(o, "sessionId"), code: codeOf(o, catalogue), attempts: practiceAttempts(o), ...evidenceOf(o) };
}

/** The body of `POST /practice/cards`: one scored quick round card of a Target. */
export interface CardSubmission {
  /** Chosen by the app; a resent card is counted and stored once. */
  cardId: string;
  code: string;
  /** The rung the card belongs to; it counts only while the Target is on it. */
  rung: Rung;
  attempts: AttemptSubmission[];
}

/** Reads `POST /practice/cards`. Throws InvalidSubmission. */
export function parseCardSubmission(body: unknown, catalogue: Catalogue): CardSubmission {
  const o = fields(body, ["cardId", "code", "rung", "attempts"]);
  if (!(EXERCISE_LADDER as readonly unknown[]).includes(o.rung)) throw new InvalidSubmission("rung", `must be one of ${EXERCISE_LADDER.join(", ")}`);
  return { cardId: idOf(o, "cardId"), code: codeOf(o, catalogue), rung: o.rung as Rung, attempts: practiceAttempts(o) };
}

/** The body of `POST /practice/assessment`: the evidence that ends an indicative Target's session made of quick round cards. */
export type AssessmentSubmission = Omit<PracticeSubmission, "attempts">;

/** Reads `POST /practice/assessment`. Throws InvalidSubmission. */
export function parseAssessment(body: unknown, catalogue: Catalogue): AssessmentSubmission {
  const o = fields(body, ["sessionId", "code", "selfAssessment", "claudeAgrees"]);
  return { sessionId: idOf(o, "sessionId"), code: codeOf(o, catalogue), ...evidenceOf(o) };
}

export function fields(body: unknown, known: readonly string[]): Record<string, unknown> {
  if (typeof body !== "object" || body === null || Array.isArray(body)) throw new InvalidSubmission("body", "must be an object");
  for (const key of Object.keys(body)) if (!known.includes(key)) throw new InvalidSubmission(`body.${key}`, "is not a known field");
  return body as Record<string, unknown>;
}

export function idOf(o: Record<string, unknown>, key: string): string {
  const id = o[key];
  if (typeof id !== "string" || !SESSION_ID.test(id)) throw new InvalidSubmission(key, "must be 8–48 lowercase letters, digits or dashes");
  return id;
}

export function codeOf({ code }: Record<string, unknown>, catalogue: Catalogue): string {
  if (typeof code !== "string" || !catalogue.items.some((i) => i.code === code)) throw new InvalidSubmission("code", "is not a catalogue code");
  return code;
}

/** The Attempts of a submission, all recorded as one activity. */
export function practiceAttempts(o: Record<string, unknown>, activity: Activity = "targeted-practice"): AttemptSubmission[] {
  const attempts = parseSubmissions({ attempts: o.attempts });
  attempts.forEach((a, i) => {
    if (a.activity !== activity) throw new InvalidSubmission(`attempts[${i}].activity`, `must be "${activity}"`);
  });
  return attempts;
}

export function evidenceOf(o: Record<string, unknown>): Pick<PracticeSubmission, "selfAssessment" | "claudeAgrees"> {
  const selfAssessment = o.selfAssessment ?? null;
  if (selfAssessment !== null && !(SELF_ASSESSMENTS as readonly unknown[]).includes(selfAssessment)) {
    throw new InvalidSubmission("selfAssessment", `must be one of ${SELF_ASSESSMENTS.join(", ")} or null`);
  }
  const claudeAgrees = o.claudeAgrees ?? null;
  if (claudeAgrees !== null && typeof claudeAgrees !== "boolean") throw new InvalidSubmission("claudeAgrees", "must be true, false or null");
  return { selfAssessment: selfAssessment as SelfAssessment | null, claudeAgrees };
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
  options: { sets: ExerciseSets; rung: Rung; threshold: number; lexicon?: Lexicon | undefined; now: Date },
): TargetSession {
  const { code, attempts, sessionId: id } = submission;
  const item = catalogueItem(catalogue, code);
  return judge(item, {
    id,
    at: options.now.toISOString(),
    rung: options.rung,
    score: targetScore(item, attempts.map((s) => s.attempt), options.lexicon, pairsOf(item, options.sets)),
    counts: itemCounts(catalogue, options.sets, code, attempts, options.lexicon),
    threshold: options.threshold,
    evidence: submission,
  });
}

function judge(
  item: CatalogueItem,
  session: Pick<TargetSession, "id" | "at" | "rung" | "score"> & {
    counts: Counts;
    threshold: number;
    evidence: Pick<PracticeSubmission, "selfAssessment" | "claudeAgrees">;
  },
): TargetSession {
  const { counts, threshold, evidence, ...base } = session;
  if (item.measure === "hard") return { ...base, passed: base.score !== null && base.score >= threshold };
  const indicator = supports(counts, threshold);
  const { selfAssessment, claudeAgrees } = evidence;
  return {
    ...base,
    indicative: { selfAssessment, claudeAgrees, indicator },
    passed: selfAssessment === "good" && claudeAgrees === true && indicator,
  };
}

interface RoundContext {
  catalogue: Catalogue;
  sets: ExerciseSets;
  settings: Settings;
  lexicon?: Lexicon | undefined;
  now: Date;
}

/** Where a quick round card or its assessment left the Targets; both null when it finished no session. */
export interface RoundOutcome {
  targets: Targets;
  session: TargetSession | null;
  promotion: Promotion;
}

/**
 * Counts one quick round card towards its Target. The cards add up across
 * rounds; as many as one practice session has make a session, scored like any
 * other. An indicative Target's session waits for `assessRound` instead, because
 * it needs the self-assessment. A card for a rung the Target has left, one
 * already counted, or a pair with a word that was not heard changes nothing. Pure.
 */
export function recordCard(targets: Targets, card: CardSubmission, context: RoundContext): RoundOutcome {
  const unchanged = { targets, session: null, promotion: null };
  const target = targets.active.find((t) => t.code === card.code);
  if (!target || target.rung !== card.rung) return unchanged;
  if (target.open?.lastCard === card.cardId || target.sessions.some((s) => s.id === card.cardId)) return unchanged;
  const { catalogue, sets, lexicon } = context;
  const item = catalogueItem(catalogue, card.code);
  const pairs = pairsOf(item, sets);
  if (card.attempts.every((s) => missedWords(item, pairs, s.attempt, lexicon).some((m) => m.heardAs === null))) return unchanged;
  const sounds = targetSounds(item, card.attempts.map((s) => s.attempt), lexicon, pairs);
  const counts = itemCounts(catalogue, sets, card.code, card.attempts, lexicon);
  const before = target.open ?? { cards: 0, scoreSum: 0, scoreCount: 0, errors: 0, opportunities: 0 };
  const open = {
    cards: before.cards + 1,
    lastCard: card.cardId,
    scoreSum: before.scoreSum + sum(sounds),
    scoreCount: before.scoreCount + sounds.length,
    errors: before.errors + counts.errors,
    opportunities: before.opportunities + counts.opportunities,
  };
  const counted = { ...targets, active: targets.active.map((t) => (t === target ? { ...t, open } : t)) };
  if (item.measure === "indicative" || open.cards < SESSION_CARDS[target.rung]) return { targets: counted, session: null, promotion: null };
  return closeSession(counted, card.code, card.cardId, { selfAssessment: null, claudeAgrees: null }, context);
}

/** Ends an indicative Target's session of quick round cards with its evidence; changes nothing before there are enough cards. Pure. */
export function assessRound(targets: Targets, assessment: AssessmentSubmission, context: RoundContext): RoundOutcome {
  const target = targets.active.find((t) => t.code === assessment.code);
  if (!target?.open || target.open.cards < SESSION_CARDS[target.rung] || target.sessions.some((s) => s.id === assessment.sessionId)) {
    return { targets, session: null, promotion: null };
  }
  return closeSession(targets, assessment.code, assessment.sessionId, assessment, context);
}

function closeSession(
  targets: Targets,
  code: string,
  id: string,
  evidence: Pick<PracticeSubmission, "selfAssessment" | "claudeAgrees">,
  { catalogue, settings, now }: RoundContext,
): RoundOutcome {
  const { open, ...target } = targets.active.find((t) => t.code === code)!;
  const session = judge(catalogueItem(catalogue, code), {
    id,
    at: now.toISOString(),
    rung: target.rung,
    score: open!.scoreCount === 0 ? null : average(open!.scoreSum, open!.scoreCount),
    counts: open!,
    threshold: thresholdFor(settings, code),
    evidence,
  });
  const closed = { ...targets, active: targets.active.map((t) => (t.code === code ? target : t)) };
  return { session, ...recordSession(closed, code, session, now) };
}
