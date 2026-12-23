import { readableWords, wordsOf, type LearnerReading, type ReadingExercise, type ReadingReport } from "@pronunciation-trainer/core";
import type { ApiResult } from "../api";
import { localDay } from "../progress/practice-day";
import { createTextQueue } from "../text-queue";

/** A report goes out at least this often while reading. */
const REPORT_SECONDS = 5 * 60;
/** Less than this is opening a book to look at it. */
const MIN_SECONDS = 10;

export interface Place {
  book: string;
  chapter: number;
  paragraph: number;
}

export type ReadingLog = ReturnType<typeof createReadingLog>;

/**
 * Measures reading: time, words and the place in the book. What was read goes
 * to the server in reports, which wait on this device until it has them.
 */
export function createReadingLog(options: {
  send: (report: ReadingReport) => Promise<ApiResult<LearnerReading>>;
  /** Told what the server has after each report. */
  onReading?: (reading: LearnerReading) => void;
  storage?: Pick<Storage, "getItem" | "setItem"> | null;
  now?: () => Date;
}) {
  const { send, onReading, now = () => new Date() } = options;
  const queue = createTextQueue<ReadingReport, LearnerReading>({
    key: "reading-reports",
    isText: ({ book, seconds }) => typeof book === "string" && typeof seconds === "number",
    send: async (report) => {
      const result = await send(report);
      if (result.kind === "ok") onReading?.(result.body);
      return result;
    },
    ...(options.storage === undefined ? {} : { storage: options.storage }),
  });
  let place: Place | null = null;
  let seconds = 0;
  let words = 0;
  /** Paragraphs of the open chapter that were counted. */
  let counted = new Set<number>();

  /** Sends what was read since the last report. */
  function report(exercise: ReadingExercise | null = null) {
    if (!place || (seconds < MIN_SECONDS && !exercise)) return;
    queue.add({ id: crypto.randomUUID(), day: localDay(now()), ...place, seconds: Math.round(seconds), words: readableWords(words, seconds), exercise });
    seconds = 0;
    words = 0;
  }

  return {
    /** The Learner is here now. */
    at(next: Place) {
      if (place?.book !== next.book || place.chapter !== next.chapter) {
        report();
        counted = new Set();
        // A glance at the chapter before belongs to neither.
        seconds = 0;
        words = 0;
      }
      place = next;
    },
    addSeconds(more: number) {
      seconds += more;
      if (seconds >= REPORT_SECONDS) report();
    },
    /** The end of a paragraph was seen or heard; each counts once while its chapter is open. */
    passed(paragraph: number, text: string) {
      if (counted.has(paragraph)) return;
      counted.add(paragraph);
      words += wordsOf(text).length;
    },
    /** A paragraph was read aloud, or its sentences shadowed. */
    exercise: (kind: ReadingExercise) => report(kind),
    /** Reading stops here, for now or for good. */
    pause: () => report(),
    /** Tries again to send what the server does not have. */
    flush: queue.flush,
  };
}
