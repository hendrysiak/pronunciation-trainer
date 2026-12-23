// Pace of speech: how fast the Learner spoke and how often they stopped, from
// the time Azure gives for each word. Used to compare two goes at the same thing.

/** A word in a recording, in seconds from the start of the recording. */
export interface SpokenWord {
  start: number;
  end: number;
}

export interface Pace {
  /** Words with a time. */
  words: number;
  /** From the first word of each recording to its last one, pauses included. */
  seconds: number;
  wordsPerMinute: number;
  /** Gaps of at least PAUSE_SECONDS between two words. */
  pauses: number;
  pauseSeconds: number;
}

/** A shorter gap belongs to normal speech: a stop consonant, a breath, the end of a phrase. */
export const PAUSE_SECONDS = 0.5;

/** With fewer words one pause changes everything. */
export const MIN_PACE_WORDS = 10;

/** Azure counts in units of 100 ns. */
const UNITS_PER_SECOND = 10_000_000;

/** The words' times in Azure's JSON result, in order; skipped words have none. Empty when the result has no times. */
export function spokenWords(raw: unknown): SpokenWord[] {
  const best = field(raw, "NBest");
  const words = field(Array.isArray(best) ? best[0] : null, "Words");
  if (!Array.isArray(words)) return [];
  return words.flatMap((word: unknown): SpokenWord[] => {
    const [offset, duration] = [field(word, "Offset"), field(word, "Duration")];
    if (typeof offset !== "number" || typeof duration !== "number" || !(offset >= 0) || !(duration > 0)) return [];
    return [{ start: offset / UNITS_PER_SECOND, end: (offset + duration) / UNITS_PER_SECOND }];
  });
}

/**
 * The pace over one or more recordings, each a list of its words' times. The
 * time between recordings does not count. Null with too few words to go by.
 */
export function speechPace(recordings: readonly (readonly SpokenWord[])[]): Pace | null {
  let words = 0;
  let seconds = 0;
  let pauses = 0;
  let pauseSeconds = 0;
  for (const recording of recordings) {
    if (recording.length === 0) continue;
    words += recording.length;
    seconds += recording.at(-1)!.end - recording[0]!.start;
    recording.slice(1).forEach((word, i) => {
      const gap = word.start - recording[i]!.end;
      // Without the rounding, 0.5 s can come out a hair shorter.
      if (Math.round(gap * 1000) / 1000 < PAUSE_SECONDS) return;
      pauses++;
      pauseSeconds += gap;
    });
  }
  if (words < MIN_PACE_WORDS || seconds <= 0) return null;
  const round = (n: number) => Math.round(n * 10) / 10;
  return { words, seconds: round(seconds), wordsPerMinute: Math.round((words / seconds) * 60), pauses, pauseSeconds: round(pauseSeconds) };
}

function field(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>)[key] : undefined;
}
