// The speaking exercises around conversations: what the Learner has done of
// Three Ways, Retelling and Without the Word, and which exercise a session may
// suggest after the conversation (Phrase Sets included).
import type { ListedPhrase } from "./phrase-reviews";
import { phraseQueue } from "./phrase-reviews";
import { currentBook, type LearnerReading } from "./reading-log";
import { isStory, storiesDue, type Story } from "./retelling";
import { SCHEMA_VERSION } from "./session";

/** One document in the data repo. It holds dates and pace, never what was said. */
export interface LearnerSpeaking {
  learnerId: string;
  schemaVersion: typeof SCHEMA_VERSION;
  /** Oldest first. */
  stories: readonly Story[];
  /** When each Three Ways situation was last done (ISO 8601), by id. */
  situations: Record<string, string>;
  /** When each Without the Word card was last explained (ISO 8601), by id. */
  cards: Record<string, string>;
}

/** Body of `GET /speaking` and `POST /stories/tellings`, and part of the other answers. */
export interface SpeakingResponse {
  /** Null when Claude answered but the date could not be stored; the exercise itself is not lost. */
  speaking: LearnerSpeaking | null;
}

export function emptySpeaking(learnerId: string): LearnerSpeaking {
  return { learnerId, schemaVersion: SCHEMA_VERSION, stories: [], situations: {}, cards: {} };
}

/** Marks a situation or a card as done now. Pure. */
export function markDone(speaking: LearnerSpeaking, list: "situations" | "cards", id: string, now: Date): LearnerSpeaking {
  return { ...speaking, [list]: { ...speaking[list], [id]: now.toISOString() } };
}

/** What to do next: entries never done, in the order of the list, then those done longest ago. Pure. */
export function leastRecent<T extends { id: string }>(entries: readonly T[], done: Readonly<Record<string, string>>): T[] {
  const at = ({ id }: T) => (Object.hasOwn(done, id) ? done[id]! : "");
  return [...entries].sort((a, b) => at(a).localeCompare(at(b)));
}

/** When each topic was last told, for `leastRecent`. */
export function topicsTold(stories: readonly Story[]): Record<string, string> {
  return Object.fromEntries(stories.map((s) => [s.topic, s.tellings[0]!.at]));
}

/** Reads the stored document; null if it is not one, so the caller never writes over it. */
export function parseSpeaking(value: unknown): LearnerSpeaking | null {
  if (!isRecord(value) || value.schemaVersion !== SCHEMA_VERSION || typeof value.learnerId !== "string") return null;
  const { stories, situations, cards } = value;
  const isDates = (v: unknown) => isRecord(v) && Object.values(v).every((d) => typeof d === "string" && !Number.isNaN(Date.parse(d)));
  if (!Array.isArray(stories) || !stories.every(isStory) || !isDates(situations) || !isDates(cards)) return null;
  return value as unknown as LearnerSpeaking;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// ---- The suggestion for a session ----

export const EXTRA_EXERCISES = ["phrases", "three-ways", "retelling", "without-word", "book-aloud", "book-shadowing"] as const;
export type ExtraExercise = (typeof EXTRA_EXERCISES)[number];

/** An exercise a session could end with. */
export interface ExtraOffer {
  exercise: ExtraExercise;
  minutes: number;
  /** Retelling only: the story whose third telling is due; null for a new story. */
  story: string | null;
}

/** Phrases said in a session's phrase step: about half a minute each. */
export const STEP_PHRASES = 4;

const EXTRA_MINUTES: Readonly<Record<ExtraExercise, number>> = { phrases: 2, "three-ways": 3, retelling: 4, "without-word": 2, "book-aloud": 2, "book-shadowing": 2 };
/** The third telling of a story: one recording. */
const LATER_MINUTES = 2;

/**
 * The exercises a session may suggest after the conversation, best first; the
 * plan takes the first one that fits, and never more than one. A story whose
 * third telling is due comes first, because its week is over. The others take
 * turns: the one done longest ago comes first. Phrases are offered only when
 * some are due. A book being read takes one turn, with a paragraph read aloud
 * and sentences shadowed by turns. What has not loaded (null) is left out. Pure.
 */
export function extraOffers(input: { phrases: readonly ListedPhrase[] | null; speaking: LearnerSpeaking | null; reading?: LearnerReading | null; now: Date }): ExtraOffer[] {
  const { phrases, speaking, reading = null, now } = input;
  const offers: { exercise: ExtraExercise; last: string }[] = [];
  const latest = (dates: readonly string[]) => dates.reduce((a, b) => (b > a ? b : a), "");
  if (phrases && phraseQueue(phrases, now).length > 0) {
    offers.push({ exercise: "phrases", last: latest(phrases.flatMap((p) => p.card?.reviewedAt ?? [])) });
  }
  if (speaking) {
    offers.push(
      { exercise: "three-ways", last: latest(Object.values(speaking.situations)) },
      { exercise: "retelling", last: latest(speaking.stories.flatMap((s) => s.tellings.map((t) => t.at))) },
      { exercise: "without-word", last: latest(Object.values(speaking.cards)) },
    );
  }
  if (reading && currentBook(reading)) {
    const { aloud = "", shadow = "" } = reading.exercises;
    offers.push({ exercise: aloud <= shadow ? "book-aloud" : "book-shadowing", last: latest([aloud, shadow]) });
  }
  const due = speaking ? storiesDue(speaking.stories, now)[0] : undefined;
  return [
    ...(due ? [{ exercise: "retelling", minutes: LATER_MINUTES, story: due.id } as const] : []),
    ...offers.sort((a, b) => a.last.localeCompare(b.last)).map(({ exercise }) => ({ exercise, minutes: EXTRA_MINUTES[exercise], story: null })),
  ];
}
