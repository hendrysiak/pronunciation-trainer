// Reviews of the Word List: FSRS decides when each word comes back, from the
// score Azure gave it. Also the Learner's own words, the words they removed,
// and how many reviews one day of 'Start' holds.
import { createEmptyCard, fsrs, Rating, State, type FSRS, type Grade } from "ts-fsrs";
import type { Lexicon } from "./content/lexicon";
import { WORD_TAGS, type WordList, type WordTag } from "./content/word-list";
import { isVowel } from "./phonemes";
import { cardScore, fields, idOf, practiceAttempts } from "./practice";
import { dayOf, InvalidSubmission, type AttemptSubmission } from "./records";
import { SCHEMA_VERSION } from "./session";

/** Azure's word score that counts as remembered well, and as remembered with difficulty; below it the word is forgotten. */
export const WORD_GRADES = { good: 80, hard: 60 } as const;
/** 'Start' holds at most this many word reviews a day; the others wait for the next day. */
export const MAX_SESSION_WORDS = 15;
/** A word that comes back only after more days than this (6 months) counts as mastered in the statistics. */
export const MASTERED_WORD_DAYS = 182;
/** The Learner's own words, at most. */
export const MAX_OWN_WORDS = 500;

/** What FSRS remembers about one word, after its first review. */
export interface WordCard {
  /** UTC day it comes back, `YYYY-MM-DD`. */
  due: string;
  /** Days from the latest review to `due`. */
  interval: number;
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
  /** ISO 8601. */
  reviewedAt: string;
  /** Id of the latest review, so one sent again is counted once. */
  lastReview: string;
}

/** A word the Learner added. */
export interface OwnWord {
  word: string;
  tag: WordTag;
  /** From the pronunciation lexicon; absent for a word it does not have. */
  ipa?: string;
  /** ISO 8601. */
  addedAt: string;
}

/** The Learner's changes to the Word List and the state of its reviews; one document in the data repo. */
export interface LearnerWords {
  learnerId: string;
  schemaVersion: typeof SCHEMA_VERSION;
  own: OwnWord[];
  /** Keys of the built-in words taken out of the reviews. */
  removed: string[];
  /** By word key; a word without a card was never reviewed. */
  cards: Record<string, WordCard>;
}

/** Body of `GET /words` and of every change to it. */
export interface WordsResponse {
  words: LearnerWords;
}

export function emptyWords(learnerId: string): LearnerWords {
  return { learnerId, schemaVersion: SCHEMA_VERSION, own: [], removed: [], cards: {} };
}

/** How a word is looked up, whatever its case. */
export function wordKey(word: string): string {
  return word.trim().replace(/\s+/g, " ").toLowerCase();
}

/** One word in the Learner's Word List, built-in or their own. */
export interface ListedWord {
  word: string;
  tag: WordTag;
  ipa?: string;
  own: boolean;
  /** Null before the first review. */
  card: WordCard | null;
}

/** The Word List as the Learner has it: the built-in words they kept, then their own. */
export function listedWords(list: WordList, words: LearnerWords): ListedWord[] {
  const removed = new Set(words.removed);
  const card = (word: string) => (Object.hasOwn(words.cards, wordKey(word)) ? words.cards[wordKey(word)]! : null);
  return [
    ...list.words
      .filter(({ word }) => !removed.has(wordKey(word)))
      .map(({ word, tag, ipa }) => ({ word, tag, ipa, own: false, card: card(word) })),
    ...words.own.map(({ word, tag, ipa }) => ({ word, tag, ...(ipa === undefined ? {} : { ipa }), own: true, card: card(word) })),
  ];
}

// ---- Reviews ----

/** Built on first use. Whole days only: a word forgotten today comes back within the round, and then tomorrow. */
let scheduler: FSRS | undefined;

export function wordGrade(score: number): Grade {
  return score >= WORD_GRADES.good ? Rating.Good : score >= WORD_GRADES.hard ? Rating.Hard : Rating.Again;
}

/**
 * Counts a review of a word with Azure's score for it. The first review of a
 * day is the one that counts: a word said again right after a correction shows
 * that it was corrected, not that it was remembered. A word that is not on the
 * Learner's list changes nothing. Pure.
 */
export function reviewWord(words: LearnerWords, list: WordList, review: { id: string; word: string; score: number }, now: Date): LearnerWords {
  const key = wordKey(review.word);
  const listed = listedWords(list, words).find((w) => wordKey(w.word) === key);
  if (!listed) return words;
  const before = listed.card;
  if (before && (before.lastReview === review.id || dayOf(before.reviewedAt) >= dayOf(now))) return words;
  scheduler ??= fsrs({ enable_short_term: false, enable_fuzz: false });
  const { card } = scheduler.next(
    before
      ? {
          due: new Date(`${before.due}T00:00:00Z`),
          stability: before.stability,
          difficulty: before.difficulty,
          elapsed_days: 0,
          scheduled_days: before.interval,
          learning_steps: 0,
          reps: before.reps,
          lapses: before.lapses,
          state: State.Review,
          last_review: new Date(before.reviewedAt),
        }
      : createEmptyCard(now),
    now,
    wordGrade(review.score),
  );
  const next: WordCard = {
    due: dayOf(card.due),
    interval: card.scheduled_days,
    stability: card.stability,
    difficulty: card.difficulty,
    reps: card.reps,
    lapses: card.lapses,
    reviewedAt: now.toISOString(),
    lastReview: review.id,
  };
  return { ...words, cards: { ...words.cards, [key]: next } };
}

const reviewedOn = (card: WordCard | null, day: string) => card !== null && dayOf(card.reviewedAt) === day;
const isDue = ({ card }: ListedWord, today: string) => card === null || card.due <= today;

/**
 * The whole list in the order to review it: due words, the most overdue first;
 * then words never reviewed, in random order; then those not due yet, the
 * soonest first; and last the ones already reviewed today.
 */
export function wordQueue(words: readonly ListedWord[], now: Date, random: () => number): ListedWord[] {
  const today = dayOf(now);
  const group = (w: ListedWord) => (reviewedOn(w.card, today) ? 3 : w.card === null ? 1 : isDue(w, today) ? 0 : 2);
  return words
    .map((word) => ({ word, group: group(word), due: word.card?.due ?? "", order: random() }))
    .sort((a, b) => a.group - b.group || a.due.localeCompare(b.due) || a.order - b.order)
    .map(({ word }) => word);
}

export interface WordStats {
  total: number;
  /** Due today or earlier, those never reviewed included. */
  due: number;
  /** Never reviewed. */
  isNew: number;
  /** Their interval is over MASTERED_WORD_DAYS; they still come back. */
  mastered: number;
  /** Due words 'Start' may still give today: a backlog is spread over days this way. */
  forStart: number;
}

export function wordStats(words: readonly ListedWord[], now: Date): WordStats {
  const today = dayOf(now);
  const due = words.filter((w) => isDue(w, today)).length;
  const doneToday = words.filter((w) => reviewedOn(w.card, today)).length;
  return {
    total: words.length,
    due,
    isNew: words.filter((w) => w.card === null).length,
    mastered: words.filter((w) => w.card !== null && w.card.interval > MASTERED_WORD_DAYS).length,
    forStart: Math.min(due, Math.max(0, MAX_SESSION_WORDS - doneToday)),
  };
}

/** The body of `POST /words/reviews`: one scored Word List card. */
export interface WordReviewSubmission {
  /** Chosen by the app; a resent review is counted and stored once. */
  reviewId: string;
  word: string;
  attempts: AttemptSubmission[];
}

/** Reads `POST /words/reviews`; the Attempt must be a word review. Throws InvalidSubmission. */
export function parseWordReview(body: unknown): WordReviewSubmission {
  const o = fields(body, ["reviewId", "word", "attempts"]);
  return { reviewId: idOf(o, "reviewId"), word: wordOf(o.word), attempts: practiceAttempts(o, "word-review") };
}

/** The score a review is graded by: the one the Learner saw on the card. */
export function wordScore({ attempts }: Pick<WordReviewSubmission, "attempts">): number {
  // Never null for a word: there is at least one Attempt.
  return cardScore(null, attempts.map((a) => a.attempt)) ?? 0;
}

// ---- The Learner's own words ----

/** One word or a short term; read aloud, so letters only. */
const WORD = /^[A-Za-z][A-Za-z'-]*( [A-Za-z][A-Za-z'-]*){0,3}$/;
const MAX_WORD_LENGTH = 40;

/** Reads the body of `POST /words`: `{ word, tag }`. Throws InvalidSubmission. */
export function parseNewWord(body: unknown): Pick<OwnWord, "word" | "tag"> {
  const o = fields(body, ["word", "tag"]);
  if (!(WORD_TAGS as readonly unknown[]).includes(o.tag)) throw new InvalidSubmission("tag", `must be one of ${WORD_TAGS.join(", ")}`);
  return { word: wordOf(o.word), tag: o.tag as WordTag };
}

/** Reads the body of `POST /words/remove`: `{ word }`. Throws InvalidSubmission. */
export function parseWordRemoval(body: unknown): string {
  return wordOf(fields(body, ["word"]).word);
}

function wordOf(value: unknown): string {
  const word = typeof value === "string" ? value.trim().replace(/\s+/g, " ").replaceAll("’", "'") : "";
  if (word.length > MAX_WORD_LENGTH || !WORD.test(word)) throw new InvalidSubmission("word", `must be 1–4 English words, at most ${MAX_WORD_LENGTH} letters`);
  return word;
}

/** The word's pronunciation, joined from the lexicon's; undefined if it lacks any part. */
export function lexiconIpa(word: string, lexicon: Lexicon): string | undefined {
  const parts = wordKey(word)
    .split(" ")
    .map((w) => lexicon.entries.get(w)?.[0]);
  if (parts.includes(undefined)) return undefined;
  return parts.map((p) => stressed(p!)).join(" ");
}

const isStressMark = (symbol: string) => symbol === "ˈ" || symbol === "ˌ";
/** Consonants that start a syllable together with the one after them, as in `ɹɪˈkwɛst`. */
const CLUSTER = { first: ["p", "b", "t", "d", "k", "ɡ", "f", "θ"], second: ["ɹ", "l", "w", "j"] };

/** `d ɪ p l ˈɔɪ` as the cards write it, `dɪˈplɔɪ`: the mark goes before the syllable, and a word of one syllable has none. */
function stressed(pronunciation: string): string {
  const sounds = pronunciation.split(" ").map((s) => (isStressMark(s[0]!) ? { mark: s[0]!, phoneme: s.slice(1) } : { mark: "", phoneme: s }));
  const vowels = sounds.flatMap(({ phoneme }, i) => (isVowel(phoneme) ? [i] : []));
  if (vowels.length < 2) return sounds.map((s) => s.phoneme).join("");
  const marks = new Map<number, string>();
  sounds.forEach(({ mark }, i) => {
    if (mark === "") return;
    const previous = vowels.filter((v) => v < i).at(-1);
    let start = i;
    if (previous === undefined) start = 0;
    else if (i - previous > 1) {
      start = i - 1;
      const cluster = CLUSTER.second.includes(sounds[start]!.phoneme) && CLUSTER.first.includes(sounds[start - 1]!.phoneme);
      if (cluster && start - 1 > previous) start--;
    }
    marks.set(start, mark);
  });
  return sounds.map(({ phoneme }, i) => `${marks.get(i) ?? ""}${phoneme}`).join("");
}

/** The list with this word added. One removed before comes back with its reviews; one already there changes nothing. Pure. */
export function addWord(words: LearnerWords, list: WordList, word: Omit<OwnWord, "addedAt">, now: Date): LearnerWords {
  const key = wordKey(word.word);
  if (words.removed.includes(key)) return { ...words, removed: words.removed.filter((w) => w !== key) };
  if (listedWords(list, words).some((w) => wordKey(w.word) === key)) return words;
  if (words.own.length >= MAX_OWN_WORDS) throw new InvalidSubmission("word", `the list holds at most ${MAX_OWN_WORDS} own words`);
  return { ...words, own: [...words.own, { ...word, addedAt: now.toISOString() }] };
}

/** The list without this word. An own word goes with its reviews; a built-in one keeps them, in case it is added again. Pure. */
export function removeWord(words: LearnerWords, list: WordList, word: string): LearnerWords {
  const key = wordKey(word);
  if (words.own.some((w) => wordKey(w.word) === key)) {
    const { [key]: _, ...cards } = words.cards;
    return { ...words, own: words.own.filter((w) => wordKey(w.word) !== key), cards };
  }
  if (words.removed.includes(key) || !list.words.some((w) => wordKey(w.word) === key)) return words;
  return { ...words, removed: [...words.removed, key] };
}

// ---- Stored document ----

/** Reads the stored document; null if it is not one, so the caller never writes over it. */
export function parseWords(value: unknown): LearnerWords | null {
  if (!isRecord(value) || value.schemaVersion !== SCHEMA_VERSION || typeof value.learnerId !== "string") return null;
  const { own, removed, cards } = value;
  const isOwn = (w: unknown) =>
    isRecord(w) &&
    typeof w.word === "string" &&
    (WORD_TAGS as readonly unknown[]).includes(w.tag) &&
    (w.ipa === undefined || typeof w.ipa === "string") &&
    isDate(w.addedAt);
  const isCard = (c: unknown) =>
    isRecord(c) &&
    isDate(c.due) &&
    isDate(c.reviewedAt) &&
    typeof c.lastReview === "string" &&
    [c.interval, c.stability, c.difficulty, c.reps, c.lapses].every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0);
  if (!Array.isArray(own) || !own.every(isOwn)) return null;
  if (!Array.isArray(removed) || !removed.every((w) => typeof w === "string")) return null;
  if (!isRecord(cards) || !Object.values(cards).every(isCard)) return null;
  return value as unknown as LearnerWords;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDate(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}
