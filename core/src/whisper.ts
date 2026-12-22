// The independent check of the Fresh Passage: Whisper transcribes the recording
// and the word error rate says how much of the text a listener that never
// scored the Learner understood. Also decides which recordings are kept.
import { wordsOf } from "./content/lexicon";
import type { DiagnosisRecord, DiagnosisSummary, FreshCheck, RecordingSlot } from "./diagnosis";
import type { LearnerState } from "./records";

/** Word errors against a reference text. The rate is errors / words. */
export interface WordErrors {
  /** Words replaced, missing or added. */
  errors: number;
  /** Words in the reference text. */
  words: number;
}

/**
 * Word errors in a transcript of a text read aloud (minimum edit distance over
 * words). Spelling choices that say nothing about speech are not errors: case,
 * punctuation, digits for number words ("3" for "three"), and one word written
 * as two or the other way round ("roll back", "roll-back", "rollback").
 */
export function wordErrors(reference: string, transcript: string): WordErrors {
  const ref = spokenWords(reference);
  const hyp = spokenWords(transcript);
  // cost[i][j]: errors between the first i reference words and the first j transcript words.
  const cost: number[][] = [];
  for (let i = 0; i <= ref.length; i++) {
    cost.push([]);
    for (let j = 0; j <= hyp.length; j++) {
      if (i === 0 || j === 0) {
        cost[i]!.push(i + j);
        continue;
      }
      let best = Math.min(
        cost[i - 1]![j]! + 1,
        cost[i]![j - 1]! + 1,
        cost[i - 1]![j - 1]! + (ref[i - 1] === hyp[j - 1] ? 0 : 1),
      );
      if (i > 1 && ref[i - 2]! + ref[i - 1]! === hyp[j - 1]) best = Math.min(best, cost[i - 2]![j - 1]!);
      if (j > 1 && hyp[j - 2]! + hyp[j - 1]! === ref[i - 1]) best = Math.min(best, cost[i - 1]![j - 2]!);
      cost[i]!.push(best);
    }
  }
  return { errors: cost[ref.length]![hyp.length]!, words: ref.length };
}

function spokenWords(text: string): string[] {
  const spelled = text
    .replace(/(\d),(?=\d{3})/g, "$1")
    .replace(/%/g, " percent")
    .replace(/\d+/g, (digits) => ` ${numberWords(Number(digits))} `);
  return wordsOf(spelled)
    .flatMap((w) => w.split("-"))
    .map((w) => (w === "ok" ? "okay" : w));
}

const SMALL = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split(" ");

/** A whole number as it is usually read; from a million up, digit by digit. */
function numberWords(n: number): string {
  if (n < 20) return SMALL[n]!;
  if (n < 100) return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${SMALL[n % 10]}` : ""}`;
  if (n < 1000) return `${SMALL[Math.floor(n / 100)]} hundred${n % 100 ? ` ${numberWords(n % 100)}` : ""}`;
  if (n < 1_000_000) return `${numberWords(Math.floor(n / 1000))} thousand${n % 1000 ? ` ${numberWords(n % 1000)}` : ""}`;
  return [...String(n)].map((d) => SMALL[Number(d)] ?? "").join(" ");
}

/** Errors over every checked chunk of a diagnosis's Fresh Passage; null when none was checked. */
export function freshWordErrors(record: Pick<DiagnosisRecord, "freshChecks">): WordErrors | null {
  if (record.freshChecks.length === 0) return null;
  return {
    errors: record.freshChecks.reduce((n, c) => n + c.errors, 0),
    words: record.freshChecks.reduce((n, c) => n + c.words, 0),
  };
}

/** The record with one chunk's Whisper check; a chunk already checked keeps its first result. Pure. */
export function withFreshCheck(record: DiagnosisRecord, check: FreshCheck): DiagnosisRecord {
  if (record.freshChecks.some((c) => c.index === check.index)) return record;
  return { ...record, freshChecks: [...record.freshChecks, check].sort((a, b) => a.index - b.index) };
}

/** Months between the first diagnosis and the second kept recording. */
export const RATING_MONTHS = 6;

/**
 * Which of the two recordings for the optional human rating a diagnosis that
 * starts now provides; null for every other one, whose audio is discarded.
 * The first is the first Baseline diagnosis (the second, if the first was
 * completed without keeping one); the other is the first diagnosis
 * RATING_MONTHS after the first. Nothing is kept once the Learner opts out.
 * `stored` holds the ids of the diagnoses whose audio really is in the data
 * repo: one that was meant to be kept but never arrived does not fill its slot.
 */
export function recordingSlot(
  state: Pick<LearnerState, "diagnoses" | "settings">,
  stored: ReadonlySet<string>,
  now: Date,
): RecordingSlot | null {
  if (!state.settings.keepRecordings) return null;
  const completed = state.diagnoses.filter((d) => d.completedAt !== null);
  const kept = (slot: RecordingSlot) => completed.some((d: DiagnosisSummary) => d.recording === slot && stored.has(d.id));
  if (completed.length < 2) return kept("baseline") ? null : "baseline";
  const due = new Date(completed[0]!.createdAt);
  due.setUTCMonth(due.getUTCMonth() + RATING_MONTHS);
  return now >= due && !kept("six-month") ? "six-month" : null;
}
