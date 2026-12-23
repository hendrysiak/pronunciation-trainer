// Retelling: the same story told again in less time, and once more about a week
// later. The tellings are compared with each other, never with a norm.
import type { RetellingTopics } from "./content/speaking";
import { dayOf, InvalidSubmission } from "./records";
import type { Pace } from "./speech-pace";
import { parseRecordId, readFields } from "./transcript";
import { addDays } from "./trend";

/** first: about 2 minutes. again: at once, in less time. later: about a week after the first. */
export const TELLING_KINDS = ["first", "again", "later"] as const;
export type TellingKind = (typeof TELLING_KINDS)[number];

/** How long each telling can take. */
export const TELLING_SECONDS: Readonly<Record<TellingKind, number>> = { first: 120, again: 90, later: 90 };
/** A shorter telling says little about pace and is not kept. */
export const MIN_TELLING_SECONDS = 20;
export const LATER_AFTER_DAYS = 7;
/** "At once": the second telling is offered while the first one is fresh. */
const AGAIN_WITHIN_MS = 60 * 60 * 1000;
/** Stories remembered; far more than a year of them. */
const MAX_STORIES = 200;

export interface Telling {
  /** Chosen by the app, so one sent again is counted once. */
  id: string;
  kind: TellingKind;
  /** ISO 8601. */
  at: string;
  pace: Pace;
}

export interface Story {
  /** Chosen by the app. */
  id: string;
  /** Id of its topic. */
  topic: string;
  /** In the order they were told; the first is always there. */
  tellings: Telling[];
}

/** The telling a story waits for, if it can be told now. */
export function nextTelling({ tellings }: Story, now: Date): TellingKind | null {
  const first = tellings[0]!;
  if (tellings.some((t) => t.kind === "later")) return null;
  if (dayOf(now) >= laterOn(first)) return "later";
  const isFresh = now.getTime() - Date.parse(first.at) <= AGAIN_WITHIN_MS;
  return isFresh && !tellings.some((t) => t.kind === "again") ? "again" : null;
}

const laterOn = (first: Telling) => addDays(dayOf(first.at), LATER_AFTER_DAYS);

/** The day of the third telling, `YYYY-MM-DD`; null once it is told. */
export function laterDue({ tellings }: Story): string | null {
  return tellings.some((t) => t.kind === "later") ? null : laterOn(tellings[0]!);
}

/** Stories whose third telling is due, the one that has waited longest first. */
export function storiesDue(stories: readonly Story[], now: Date): Story[] {
  return stories.filter((s) => nextTelling(s, now) === "later").sort((a, b) => a.tellings[0]!.at.localeCompare(b.tellings[0]!.at));
}

/** A change of less than this share is called the same: no two tellings are alike. */
const SAME_WITHIN = 0.05;

export interface TellingView {
  telling: Telling;
  pausesPerMinute: number;
  /** Against the first telling of the story; null for the first itself. */
  change: { rate: "faster" | "slower" | "same"; pauses: "fewer" | "more" | "same" } | null;
}

/** The tellings of one story next to each other: a trend, with no pass or fail. Pure. */
export function compareTellings({ tellings }: Story): TellingView[] {
  // Per minute, because each telling is shorter than the one before.
  const perMinute = ({ pauses, seconds }: Pace) => Math.round((pauses / seconds) * 600) / 10;
  const direction = <T extends string>(now: number, before: number, up: T, down: T): T | "same" =>
    Math.abs(now - before) <= before * SAME_WITHIN ? "same" : now > before ? up : down;
  const first = tellings[0]!;
  return tellings.map((telling, i) => ({
    telling,
    pausesPerMinute: perMinute(telling.pace),
    change:
      i === 0
        ? null
        : {
            rate: direction(telling.pace.wordsPerMinute, first.pace.wordsPerMinute, "faster", "slower"),
            pauses: direction(perMinute(telling.pace), perMinute(first.pace), "more", "fewer"),
          },
  }));
}

/** The body of `POST /stories/tellings`: numbers only, the recording itself goes to `POST /attempts`. */
export interface TellingSubmission {
  id: string;
  /** Id of the story; an unknown one starts a new story. */
  story: string;
  topic: string;
  pace: Pace;
}

/** Whether there is enough speech in it to compare. */
export function isLongEnough(pace: Pace | null): pace is Pace {
  return pace !== null && pace.seconds >= MIN_TELLING_SECONDS;
}

/** Reads `POST /stories/tellings`. Throws InvalidSubmission. */
export function parseTelling(body: unknown, { topics }: RetellingTopics): TellingSubmission {
  const o = readFields(body, "body", ["id", "story", "topic", "pace"]);
  const topic = topics.find((t) => t.id === o.topic);
  if (!topic) throw new InvalidSubmission("topic", "is not a topic of Retelling");
  const p = readFields(o.pace, "pace", ["words", "seconds", "wordsPerMinute", "pauses", "pauseSeconds"]);
  if (!isPace(p)) throw new InvalidSubmission("pace", "is not the pace of a telling");
  if (!isLongEnough(p)) throw new InvalidSubmission("pace.seconds", `must be at least ${MIN_TELLING_SECONDS}`);
  return { id: parseRecordId(o.id), story: parseRecordId(o.story), topic: topic.id, pace: p };
}

/** Far above any telling, so that a broken number is refused. */
const MAX_PACE = 2000;

function isPace(value: unknown): value is Pace {
  if (typeof value !== "object" || value === null) return false;
  const p = value as Record<string, unknown>;
  const { words, seconds, pauseSeconds } = p;
  if (![words, seconds, p.wordsPerMinute, p.pauses, pauseSeconds].every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= MAX_PACE)) return false;
  return (words as number) > 0 && (seconds as number) > 0;
}

/**
 * Adds a telling, as the kind it is by now: the third one from LATER_AFTER_DAYS
 * after the first, the second one before that. One sent again, or one too many
 * (told on another device meanwhile), changes nothing. Pure.
 */
export function addTelling(stories: readonly Story[], { id, story: storyId, topic, pace }: TellingSubmission, now: Date): readonly Story[] {
  const telling = (kind: TellingKind): Telling => ({ id, kind, at: now.toISOString(), pace });
  const story = stories.find((s) => s.id === storyId);
  if (!story) return [...stories, { id: storyId, topic, tellings: [telling("first")] }].slice(-MAX_STORIES);
  const kind = dayOf(now) >= laterOn(story.tellings[0]!) ? "later" : "again";
  if (story.tellings.some((t) => t.id === id || t.kind === kind || t.kind === "later")) return stories;
  return stories.map((s) => (s === story ? { ...s, tellings: [...s.tellings, telling(kind)] } : s));
}

/** Whether a stored value is a story. */
export function isStory(value: unknown): value is Story {
  if (typeof value !== "object" || value === null) return false;
  const { id, topic, tellings } = value as Record<string, unknown>;
  const isTelling = (t: unknown) => {
    const { id, kind, at, pace } = (t ?? {}) as Record<string, unknown>;
    return typeof id === "string" && (TELLING_KINDS as readonly unknown[]).includes(kind) && typeof at === "string" && !Number.isNaN(Date.parse(at)) && isPace(pace);
  };
  return typeof id === "string" && typeof topic === "string" && Array.isArray(tellings) && tellings.length > 0 && tellings.every(isTelling);
}
