// Second Take: the same conversation once more after the feedback, at once or
// the next day. What is kept of a take is what the next one is compared with.
import { BEHAVIOUR_IDS, type BehaviourId } from "./content/behaviours";
import { OPENING_KINDS, type Opening } from "./openings";
import { InvalidSubmission } from "./records";
import type { Pace } from "./speech-pace";
import { plainWords, readFields } from "./transcript";

/** Until the end of the next day, wherever the day ends for the Learner. */
export const SECOND_TAKE_HOURS = 48;
/** Weak words kept of one take. */
export const MAX_WEAK_WORDS = 50;
const MAX_WORD_LENGTH = 60;

/** A sentence that could have been richer, as shown after the take. */
export interface TakeSuggestion {
  /** The Focus Item's. */
  title: string;
  sentence: string;
  richer: string;
}

/** What is measured in the app when a take ends. */
export interface TakeMeasures {
  behaviour: BehaviourId | null;
  /** Null when there was too little speech. */
  pace: Pace | null;
  /** Lower case, each once. */
  weakWords: string[];
}

/** One conversation, as the next take of it needs it. */
export interface Take extends TakeMeasures {
  /** The conversation's id. */
  id: string;
  /** When it ended. */
  at: string;
  scenarioId: string;
  openings: Opening[];
  suggestions: TakeSuggestion[];
}

/** The part of `POST /range/analyse` about the take. */
export interface TakeSubmission extends TakeMeasures {
  scenarioId: string;
  /** It was already a second take: the same conversation is not offered again. */
  isSecond: boolean;
}

/** Reads the `take` of a finished conversation. Throws InvalidSubmission. */
export function parseTakeSubmission(value: unknown): TakeSubmission {
  const o = readFields(value, "take", ["scenarioId", "isSecond", "behaviour", "pace", "weakWords"]);
  if (typeof o.scenarioId !== "string" || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(o.scenarioId)) throw new InvalidSubmission("take.scenarioId", "is not a scenario id");
  if (typeof o.isSecond !== "boolean") throw new InvalidSubmission("take.isSecond", "must be true or false");
  const measures = readMeasures(o);
  if (!measures) throw new InvalidSubmission("take", "has a behaviour, pace or weak words that cannot be read");
  return { scenarioId: o.scenarioId, isSecond: o.isSecond, ...measures };
}

/** The take to offer again after this conversation: it replaces an earlier one, and a second take leaves none. One that arrives late changes nothing. */
export function nextTake(kept: Take | null, take: Take, isSecond: boolean): Take | null {
  if (kept && kept.at > take.at) return kept;
  return isSecond ? null : take;
}

/** The kept take while it can still be done again. */
export function offeredTake(kept: Take | null, now: Date): Take | null {
  return kept && now.getTime() - Date.parse(kept.at) < SECOND_TAKE_HOURS * 3_600_000 ? kept : null;
}

/** Reads a stored take; null if it is not one: it is only an offer, so nothing else is lost with it. */
export function parseTake(value: unknown): Take | null {
  if (!isRecord(value) || typeof value.id !== "string" || typeof value.scenarioId !== "string") return null;
  if (typeof value.at !== "string" || Number.isNaN(Date.parse(value.at)) || !readMeasures(value)) return null;
  const texts = (v: unknown, keys: string[]) => isRecord(v) && keys.every((k) => typeof v[k] === "string");
  const isOpening = (o: unknown) => texts(o, ["kind", "code", "title"]) && (OPENING_KINDS as readonly unknown[]).includes((o as Opening).kind);
  if (!Array.isArray(value.openings) || !value.openings.every(isOpening)) return null;
  if (!Array.isArray(value.suggestions) || !value.suggestions.every((s) => texts(s, ["title", "sentence", "richer"]))) return null;
  return value as unknown as Take;
}

function readMeasures({ behaviour, pace, weakWords }: Record<string, unknown>): TakeMeasures | null {
  if (behaviour !== null && !(BEHAVIOUR_IDS as readonly unknown[]).includes(behaviour)) return null;
  const isPace = isRecord(pace) && ["words", "seconds", "wordsPerMinute", "pauses", "pauseSeconds"].every((k) => typeof pace[k] === "number" && pace[k] >= 0) && (pace.seconds as number) > 0;
  if (pace !== null && !isPace) return null;
  if (!Array.isArray(weakWords) || weakWords.length > MAX_WEAK_WORDS || !weakWords.every((w) => typeof w === "string" && w !== "" && w.length <= MAX_WORD_LENGTH)) return null;
  return { behaviour: behaviour as BehaviourId | null, pace: pace as Pace | null, weakWords };
}

/** The weak words of a conversation as a take keeps them. */
export function takeWeakWords(words: readonly string[]): string[] {
  return [...new Set(words.map((w) => w.toLowerCase()))].filter((w) => w !== "" && w.length <= MAX_WORD_LENGTH).slice(0, MAX_WEAK_WORDS);
}

export interface PaceView {
  wordsPerMinute: number;
  /** Takes differ in length, so pauses are compared per minute. */
  pausesPerMinute: number;
}

/** What changed from one take to the next. It says nothing about good or bad. */
export interface TakeComparison {
  /** The first take's suggestions, and whether the Learner used that phrase or structure this time; null while that is not known. */
  suggestions: { title: string; richer: string; used: boolean }[] | null;
  /** The first take's weak words. */
  words: {
    /** Said again, and no longer weak. */
    clear: string[];
    stillWeak: string[];
    notSaid: string[];
  };
  /** Null when one of the takes has too little speech. */
  pace: { before: PaceView; now: PaceView } | null;
}

/**
 * Compares a take with the one before it. `said` is everything the Learner said
 * this time; `used` the titles of what they used correctly, null before Claude
 * has looked at it.
 */
export function compareTakes(first: Take, second: { pace: Pace | null; weakWords: readonly string[]; said: string; used: readonly string[] | null }): TakeComparison {
  const said = plainWords(second.said);
  const weak = new Set(second.weakWords);
  const { used } = second;
  const stillWeak = first.weakWords.filter((w) => weak.has(w));
  const others = first.weakWords.filter((w) => !weak.has(w));
  const isSaid = (word: string) => said.includes(plainWords(word));
  return {
    suggestions: used && first.suggestions.map(({ title, richer }) => ({ title, richer, used: used.includes(title) })),
    words: { clear: others.filter(isSaid), stillWeak, notSaid: others.filter((w) => !isSaid(w)) },
    pace: first.pace && second.pace && { before: paceView(first.pace), now: paceView(second.pace) },
  };
}

function paceView({ wordsPerMinute, pauses, seconds }: Pace): PaceView {
  return { wordsPerMinute, pausesPerMinute: Math.round((pauses / seconds) * 600) / 10 };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
