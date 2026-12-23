// Phrase Sets said aloud: the Learner sees the plainer wording, recalls the
// natural one in a sentence of their own, and Claude checks how it was used.
// FSRS decides when each item comes back. Items stay apart from Focus Items.
import { Rating, type Grade } from "ts-fsrs";
import type { PhraseSet, PhraseSetItem, PhraseSets } from "./content/phrase-sets";
import { dayOf, InvalidSubmission } from "./records";
import { isReviewCard, reviewCard, type ReviewCard } from "./review-card";
import { SCHEMA_VERSION } from "./session";
import { parseRecordId, plainWords, readFields } from "./transcript";

/** A new set is suggested when at most this many reviews are due. */
export const MAX_SUGGEST_DUE = 10;
/** Items in one round of reviews, at most. */
export const PHRASE_ROUND = 10;
/** Longest sentence that is checked: far above 30 seconds of speech. */
export const MAX_PHRASE_SENTENCE = 800;
/** Far above the line or two in Polish that is asked for. */
const MAX_FEEDBACK_LENGTH = 400;

/** A set the Learner has taken. */
export interface TakenSet {
  code: string;
  /** ISO 8601. */
  takenAt: string;
}

/** The sets the Learner has taken and the state of their reviews; one document in the data repo. */
export interface LearnerPhrases {
  learnerId: string;
  schemaVersion: typeof SCHEMA_VERSION;
  /** In the order they were taken. */
  sets: TakenSet[];
  /** By item code; an item without a card was never reviewed. */
  cards: Record<string, ReviewCard>;
}

/** Body of `GET /phrases` and `POST /phrases/sets`. */
export interface PhrasesResponse {
  phrases: LearnerPhrases;
}

export function emptyPhrases(learnerId: string): LearnerPhrases {
  return { learnerId, schemaVersion: SCHEMA_VERSION, sets: [], cards: {} };
}

/** An item of a set the Learner has taken. */
export interface ListedPhrase {
  item: PhraseSetItem;
  set: PhraseSet;
  /** Null before the first review. */
  card: ReviewCard | null;
}

/** The items of every set taken, in the order they were taken. */
export function listedPhrases({ sets }: PhraseSets, phrases: LearnerPhrases): ListedPhrase[] {
  return phrases.sets.flatMap(({ code }) => {
    const set = sets.find((s) => s.code === code);
    return set ? set.items.map((item) => ({ item, set, card: cardOf(phrases, item.code) })) : [];
  });
}

const cardOf = ({ cards }: LearnerPhrases, code: string) => (Object.hasOwn(cards, code) ? cards[code]! : null);

/** The phrases with this set taken; one taken before changes nothing. Pure. */
export function takePhraseSet(phrases: LearnerPhrases, code: string, now: Date): LearnerPhrases {
  if (phrases.sets.some((s) => s.code === code)) return phrases;
  return { ...phrases, sets: [...phrases.sets, { code, takenAt: now.toISOString() }] };
}

/** Items due now: the most overdue first, then those never reviewed. */
export function phraseQueue(listed: readonly ListedPhrase[], now: Date): ListedPhrase[] {
  const today = dayOf(now);
  const reviewed = listed.filter((p) => p.card !== null && p.card.due <= today).sort((a, b) => a.card!.due.localeCompare(b.card!.due));
  return [...reviewed, ...listed.filter((p) => p.card === null)];
}

export interface PhraseStats {
  /** Items of the sets taken. */
  total: number;
  /** Due today or earlier, those never reviewed included. */
  due: number;
  /** Sets not taken yet, the most useful first. */
  left: PhraseSet[];
  /** The next set, when the backlog leaves room for it. */
  suggested: PhraseSet | null;
}

/**
 * What is due and whether to suggest a new set: only when at most
 * MAX_SUGGEST_DUE reviews are due and every item taken was reviewed once. The
 * Learner can take any set that is left at any time.
 */
export function phraseStats(phraseSets: PhraseSets, phrases: LearnerPhrases, now: Date): PhraseStats {
  const listed = listedPhrases(phraseSets, phrases);
  const due = phraseQueue(listed, now).length;
  const left = phraseSets.sets.filter((s) => !phrases.sets.some((t) => t.code === s.code));
  const hasRoom = due <= MAX_SUGGEST_DUE && listed.every((p) => p.card !== null);
  return { total: listed.length, due, left, suggested: hasRoom ? (left[0] ?? null) : null };
}

/** The first letter of each word, the others as dots: `f····· o··`. */
export function phraseHint(phrase: string): string {
  return phrase.replace(/(\p{L})([\p{L}']*)/gu, (_, first: string, rest: string) => first + "·".repeat(rest.length));
}

// ---- Checking a sentence ----

/**
 * correct: the phrase is there, with the right form and meaning. almost: the
 * phrase is there, but its form or the way it is built into the sentence is
 * wrong. missing: another wording, another meaning, or nothing said.
 */
export const PHRASE_RESULTS = ["correct", "almost", "missing"] as const;
export type PhraseResult = (typeof PHRASE_RESULTS)[number];

export interface PhraseCheck {
  result: PhraseResult;
  /** The sentence put right, with the phrase in it; empty when there is nothing to put right. */
  corrected: string;
  /** In Polish; can be empty for a correct sentence. */
  feedback: string;
}

/** The FSRS grade of a check. With the hint, the phrase was recalled with difficulty at best. */
export function phraseGrade(result: PhraseResult, hinted: boolean): Grade {
  if (result === "missing") return Rating.Again;
  return result === "correct" && !hinted ? Rating.Good : Rating.Hard;
}

/** The body of `POST /phrases/check`. */
export interface PhraseCheckSubmission {
  /** Chosen by the app; a review sent again is counted once. */
  id: string;
  /** Item code. */
  code: string;
  /** What the Learner said; empty when they did not remember the phrase. */
  sentence: string;
  /** They looked at the first letters. */
  hinted: boolean;
}

/** Body of the answer to `POST /phrases/check`. */
export interface PhraseCheckResponse extends PhrasesResponse {
  check: PhraseCheck;
}

/** Reads `POST /phrases/check`. Throws InvalidSubmission. */
export function parsePhraseCheck(body: unknown, { sets }: PhraseSets): { id: string; item: PhraseSetItem; sentence: string; hinted: boolean } {
  const o = readFields(body, "body", ["id", "code", "sentence", "hinted"]);
  const item = sets.flatMap((s) => s.items).find((i) => i.code === o.code);
  if (!item) throw new InvalidSubmission("code", "is not in the Phrase Sets");
  if (typeof o.sentence !== "string" || o.sentence.length > MAX_PHRASE_SENTENCE) {
    throw new InvalidSubmission("sentence", `must be text of at most ${MAX_PHRASE_SENTENCE} characters`);
  }
  if (typeof o.hinted !== "boolean") throw new InvalidSubmission("hinted", "must be true or false");
  return { id: parseRecordId(o.id), item, sentence: o.sentence.trim(), hinted: o.hinted };
}

/** Reads `POST /phrases/sets`: `{ code }`. Throws InvalidSubmission. */
export function parsePhraseSetChoice(body: unknown, { sets }: PhraseSets): string {
  const { code } = readFields(body, "body", ["code"]);
  const set = sets.find((s) => s.code === code);
  if (!set) throw new InvalidSubmission("code", "is not a Phrase Set");
  return set.code;
}

/** The check of an item the Learner did not remember: there is nothing to ask Claude about. */
export function forgottenPhrase(): PhraseCheck {
  return { result: "missing", corrected: "", feedback: "" };
}

/** The JSON schema of Claude's check. */
export function phraseCheckSchema(): Record<string, unknown> {
  const text = { type: "string" };
  // Plain text for the code: another one than was asked about is dropped when the answer is read.
  const properties = { code: text, result: { type: "string", enum: [...PHRASE_RESULTS] }, corrected: text, feedback: text };
  return { type: "object", additionalProperties: false, required: Object.keys(properties), properties };
}

/** Claude's check of a sentence with this item; null if it does not follow the schema or names another item. */
export function readPhraseCheck(value: unknown, item: PhraseSetItem, sentence: string): PhraseCheck | null {
  if (typeof value !== "object" || value === null) return null;
  const { code, result, corrected, feedback } = value as Record<string, unknown>;
  if (code !== item.code || !(PHRASE_RESULTS as readonly unknown[]).includes(result)) return null;
  if (typeof corrected !== "string" || typeof feedback !== "string" || feedback.length > MAX_FEEDBACK_LENGTH) return null;
  // A correction that changes no word corrects nothing.
  const changes = plainWords(corrected) !== plainWords(sentence) && corrected.length <= 2 * sentence.length + 150;
  const check = { result: result as PhraseResult, corrected: changes ? corrected.trim() : "", feedback: feedback.trim() };
  // The Learner has to learn what was wrong.
  return check.result !== "correct" && check.corrected === "" && check.feedback === "" ? null : check;
}

/**
 * Counts a review of an item; only the first one of a day counts. An item of a
 * set the Learner has not taken changes nothing. Pure.
 */
export function reviewPhrase(phrases: LearnerPhrases, phraseSets: PhraseSets, review: { id: string; code: string; grade: Grade }, now: Date): LearnerPhrases {
  if (!listedPhrases(phraseSets, phrases).some((p) => p.item.code === review.code)) return phrases;
  const before = cardOf(phrases, review.code);
  const next = reviewCard(before, review, now);
  return next === before ? phrases : { ...phrases, cards: { ...phrases.cards, [review.code]: next } };
}

/** Counts the correct uses in a conversation as good reviews on the day it was held; an item not used is left as it is. Pure. */
export function reviewUsedPhrases(phrases: LearnerPhrases, phraseSets: PhraseSets, talk: { id: string; createdAt: string; phrases: readonly { code: string }[] }): LearnerPhrases {
  return talk.phrases.reduce((p, { code }) => reviewPhrase(p, phraseSets, { id: talk.id, code, grade: Rating.Good }, new Date(talk.createdAt)), phrases);
}

// ---- Stored document ----

/** Reads the stored document; null if it is not one, so the caller never writes over it. */
export function parsePhrases(value: unknown): LearnerPhrases | null {
  if (!isRecord(value) || value.schemaVersion !== SCHEMA_VERSION || typeof value.learnerId !== "string") return null;
  const { sets, cards } = value;
  const isTaken = (s: unknown) => isRecord(s) && typeof s.code === "string" && typeof s.takenAt === "string" && !Number.isNaN(Date.parse(s.takenAt));
  if (!Array.isArray(sets) || !sets.every(isTaken)) return null;
  if (!isRecord(cards) || !Object.values(cards).every(isReviewCard)) return null;
  return value as unknown as LearnerPhrases;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
