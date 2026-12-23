// The Vocabulary List: words and whole sentences from books whose meaning the
// Learner wants to keep. A card shows the sentence, the Learner recalls the
// meaning, looks at it and says how it went; FSRS decides when it comes back.
import { Rating, type Grade } from "ts-fsrs";
import { MAX_CONTEXT } from "./book-text";
import { dayOf, InvalidSubmission } from "./records";
import { isReviewCard, reviewCard, type ReviewCard } from "./review-card";
import { SCHEMA_VERSION } from "./session";
import { parseRecordId, readFields } from "./transcript";
import { MAX_SESSION_WORDS, wordKey } from "./word-reviews";

/** Words on the list, at most: every request that touches it reads all of it. */
export const MAX_VOCABULARY = 1000;
/** Cards in one round started by hand. */
export const VOCABULARY_ROUND = 15;
/** The context, with the marks of a cut. */
const MAX_SENTENCE = MAX_CONTEXT + 20;
const MAX_TERM = 60;
/** Longest sentence translated and kept as a whole. */
export const MAX_WHOLE_SENTENCE = 800;
/** Polish takes a little more room than English. */
const MAX_SENTENCE_TRANSLATION = 1600;
const MAX_TRANSLATION = 120;

export interface VocabularyWord {
  /** The word or expression in its dictionary form: `give up`; for a whole sentence, the sentence. */
  term: string;
  /** Learned as a whole sentence; `sentence` and `form` are empty then. */
  whole?: true;
  /** Its meaning in the sentence, in Polish. */
  translation: string;
  /** The sentence it was met in. */
  sentence: string;
  /** The word as it stands in the sentence: `gave`. */
  form: string;
  /** Id of the book; null when it is not from one. */
  book: string | null;
  /** ISO 8601. */
  addedAt: string;
  /** Null before the first review. */
  card: ReviewCard | null;
}

/** One document in the data repo. */
export interface LearnerVocabulary {
  learnerId: string;
  schemaVersion: typeof SCHEMA_VERSION;
  /** Oldest first; each term once. */
  words: VocabularyWord[];
}

/** Body of `GET /vocabulary` and of every change to it. */
export interface VocabularyResponse {
  vocabulary: LearnerVocabulary;
}

export function emptyVocabulary(learnerId: string): LearnerVocabulary {
  return { learnerId, schemaVersion: SCHEMA_VERSION, words: [] };
}

/** How the Learner says a word went, and its FSRS grade. */
export const VOCABULARY_GRADES = ["forgot", "hard", "knew"] as const;
export type VocabularyGrade = (typeof VOCABULARY_GRADES)[number];
const FSRS_GRADES: Readonly<Record<VocabularyGrade, Grade>> = { forgot: Rating.Again, hard: Rating.Hard, knew: Rating.Good };

export type NewVocabularyWord = Omit<VocabularyWord, "addedAt" | "card">;

/** The list with this word added; a term already there keeps its sentence and its reviews. Pure. */
export function addVocabulary(vocabulary: LearnerVocabulary, word: NewVocabularyWord, now: Date): LearnerVocabulary {
  if (findTerm(vocabulary, word.term)) return vocabulary;
  if (vocabulary.words.length >= MAX_VOCABULARY) throw new InvalidSubmission("term", `the list holds at most ${MAX_VOCABULARY} words`);
  return { ...vocabulary, words: [...vocabulary.words, { ...word, addedAt: now.toISOString(), card: null }] };
}

/** The list without this term and its reviews. Pure. */
export function removeVocabulary(vocabulary: LearnerVocabulary, term: string): LearnerVocabulary {
  const found = findTerm(vocabulary, term);
  return found ? { ...vocabulary, words: vocabulary.words.filter((w) => w !== found) } : vocabulary;
}

export function findTerm(vocabulary: Pick<LearnerVocabulary, "words">, term: string): VocabularyWord | undefined {
  return vocabulary.words.find((w) => wordKey(w.term) === wordKey(term));
}

/** Counts a review; only the first one of a day counts, and a term not on the list changes nothing. Pure. */
export function reviewVocabulary(vocabulary: LearnerVocabulary, review: { id: string; term: string; grade: VocabularyGrade }, now: Date): LearnerVocabulary {
  const found = findTerm(vocabulary, review.term);
  if (!found) return vocabulary;
  const card = reviewCard(found.card, { id: review.id, grade: FSRS_GRADES[review.grade] }, now);
  return card === found.card ? vocabulary : { ...vocabulary, words: vocabulary.words.map((w) => (w === found ? { ...w, card } : w)) };
}

/** What is due: the most overdue first, then words never reviewed in the order they were added. */
export function vocabularyQueue(words: readonly VocabularyWord[], now: Date): VocabularyWord[] {
  const today = dayOf(now);
  return [
    ...words.filter((w) => w.card !== null && w.card.due <= today).sort((a, b) => a.card!.due.localeCompare(b.card!.due)),
    ...words.filter((w) => w.card === null),
  ];
}

export interface VocabularyStats {
  total: number;
  /** Due today or earlier, those never reviewed included. */
  due: number;
  reviewedToday: number;
}

export function vocabularyStats(words: readonly VocabularyWord[], now: Date): VocabularyStats {
  const today = dayOf(now);
  return {
    total: words.length,
    due: vocabularyQueue(words, now).length,
    reviewedToday: words.filter((w) => w.card !== null && dayOf(w.card.reviewedAt) === today).length,
  };
}

/**
 * How many cards of each list 'Start' may still give today: MAX_SESSION_WORDS
 * for both together. Each gets up to half, and what one does not need goes to
 * the other. `wordList.forStart` already leaves out the words reviewed today.
 */
export function sharedReviews(wordList: { forStart: number }, vocabulary: Pick<VocabularyStats, "due" | "reviewedToday">, wordsToday: number): { words: number; vocabulary: number } {
  const room = Math.max(0, MAX_SESSION_WORDS - wordsToday - vocabulary.reviewedToday);
  const forVocabulary = Math.min(vocabulary.due, Math.max(Math.floor(room / 2), room - wordList.forStart));
  return { words: Math.min(wordList.forStart, room - forVocabulary), vocabulary: forVocabulary };
}

// ---- Requests ----

/** Reads `POST /vocabulary`. Throws InvalidSubmission. */
export function parseNewVocabulary(body: unknown): NewVocabularyWord {
  const o = readFields(body, "body", ["term", "translation", "sentence", "form", "book", "whole"]);
  const book = o.book ?? null;
  if (book !== null && (typeof book !== "string" || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(book))) throw new InvalidSubmission("book", "is not a book id");
  if (o.whole !== undefined && o.whole !== true) throw new InvalidSubmission("whole", "must be true or left out");
  if (o.whole) return { term: textOf(o.term, "term", MAX_WHOLE_SENTENCE), translation: textOf(o.translation, "translation", MAX_SENTENCE_TRANSLATION), sentence: "", form: "", book, whole: true };
  return {
    term: textOf(o.term, "term", MAX_TERM),
    translation: textOf(o.translation, "translation", MAX_TRANSLATION),
    sentence: textOf(o.sentence, "sentence", MAX_SENTENCE),
    form: textOf(o.form, "form", MAX_TERM),
    book,
  };
}

/** Reads `POST /vocabulary/remove`: `{ term }`. Throws InvalidSubmission. */
export function parseVocabularyRemoval(body: unknown): string {
  return textOf(readFields(body, "body", ["term"]).term, "term", MAX_WHOLE_SENTENCE);
}

/** The body of `POST /vocabulary/reviews`. */
export interface VocabularyReview {
  /** Chosen by the app; a review sent again is counted once. */
  id: string;
  term: string;
  grade: VocabularyGrade;
}

/** Reads `POST /vocabulary/reviews`. Throws InvalidSubmission. */
export function parseVocabularyReview(body: unknown): VocabularyReview {
  const o = readFields(body, "body", ["id", "term", "grade"]);
  if (!(VOCABULARY_GRADES as readonly unknown[]).includes(o.grade)) throw new InvalidSubmission("grade", `must be one of ${VOCABULARY_GRADES.join(", ")}`);
  return { id: parseRecordId(o.id), term: textOf(o.term, "term", MAX_WHOLE_SENTENCE), grade: o.grade as VocabularyGrade };
}

function textOf(value: unknown, path: string, max: number): string {
  const text = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  if (text === "" || text.length > max) throw new InvalidSubmission(path, `must be text of 1–${max} characters`);
  return text;
}

// ---- Translation ----

/** The body of `POST /reading/translate`. */
export interface TranslationRequest {
  /** The word as it stands in the text. */
  word: string;
  /** The sentence around it. */
  sentence: string;
}

/** What a word means where it stands. */
export interface Translation {
  /** The word, or the expression it is part of here, in its dictionary form. */
  term: string;
  /** In Polish. */
  translation: string;
  /** One short remark in Polish, e.g. that the word is dated; empty when there is none. */
  note: string;
}

/** Body of the answer to `POST /reading/translate`. */
export interface TranslationResponse {
  translation: Translation;
  /** From the lexicon; null for a word it does not have. */
  ipa: string | null;
}

/** Reads `POST /reading/translate`. Throws InvalidSubmission. */
export function parseTranslationRequest(body: unknown): TranslationRequest {
  const o = readFields(body, "body", ["word", "sentence"]);
  const request = { word: textOf(o.word, "word", MAX_TERM), sentence: textOf(o.sentence, "sentence", MAX_SENTENCE) };
  if (!request.sentence.includes(request.word)) throw new InvalidSubmission("word", "is not in the sentence");
  return request;
}

export function translationSchema(): Record<string, unknown> {
  const text = { type: "string" };
  return { type: "object", additionalProperties: false, required: ["term", "translation", "note"], properties: { term: text, translation: text, note: text } };
}

/** The body of `POST /reading/translate/sentence`. */
export interface SentenceRequest {
  sentence: string;
  /** The text around it, which says who is meant. */
  context: string;
}

/** A whole sentence in Polish. */
export interface SentenceTranslation {
  translation: string;
  /** In Polish, on the one expression or structure that is hardest to work out; empty when there is none. */
  note: string;
}

/** Longest text sent around a sentence. */
const MAX_SENTENCE_CONTEXT = 2200;

/** Reads `POST /reading/translate/sentence`. Throws InvalidSubmission. */
export function parseSentenceRequest(body: unknown): SentenceRequest {
  const o = readFields(body, "body", ["sentence", "context"]);
  return { sentence: textOf(o.sentence, "sentence", MAX_WHOLE_SENTENCE), context: textOf(o.context, "context", MAX_SENTENCE_CONTEXT) };
}

export function sentenceTranslationSchema(): Record<string, unknown> {
  const text = { type: "string" };
  return { type: "object", additionalProperties: false, required: ["translation", "note"], properties: { translation: text, note: text } };
}

/** Claude's translation of a sentence; null if it does not follow the schema or does not fit a card. */
export function readSentenceTranslation(value: unknown): SentenceTranslation | null {
  if (typeof value !== "object" || value === null) return null;
  const { translation, note } = value as Record<string, unknown>;
  if (typeof translation !== "string" || translation.trim() === "" || translation.trim().length > MAX_SENTENCE_TRANSLATION || typeof note !== "string") return null;
  return { translation: translation.trim(), note: note.trim().length <= 300 ? note.trim() : "" };
}

/** Claude's translation; null if it does not follow the schema or does not fit a card. */
export function readTranslation(value: unknown): Translation | null {
  if (typeof value !== "object" || value === null) return null;
  const { term, translation, note } = value as Record<string, unknown>;
  const fits = (v: unknown, max: number): v is string => typeof v === "string" && v.trim() !== "" && v.trim().length <= max;
  if (!fits(term, MAX_TERM) || !fits(translation, MAX_TRANSLATION) || typeof note !== "string") return null;
  // A remark that runs on is only extra: the translation still counts.
  return { term: term.trim(), translation: translation.trim(), note: note.trim().length <= 200 ? note.trim() : "" };
}

// ---- Stored document ----

/** Reads the stored document; null if it is not one, so the caller never writes over it. */
export function parseVocabulary(value: unknown): LearnerVocabulary | null {
  if (!isRecord(value) || value.schemaVersion !== SCHEMA_VERSION || typeof value.learnerId !== "string") return null;
  const isWord = (w: unknown) =>
    isRecord(w) &&
    [w.term, w.translation, w.sentence, w.form, w.addedAt].every((v) => typeof v === "string") &&
    (w.whole === undefined || w.whole === true) &&
    (w.book === null || typeof w.book === "string") &&
    (w.card === null || isReviewCard(w.card));
  return Array.isArray(value.words) && value.words.every(isWord) ? (value as unknown as LearnerVocabulary) : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
