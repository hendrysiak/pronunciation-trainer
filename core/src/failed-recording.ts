// A recording that got no score. It is kept without its audio, only to find out later
// why scoring failed; it never counts as practice.
import { InvalidSubmission, number, object, oneOf, text } from "./records";
import { SCHEMA_VERSION } from "./session";

export const FAILED_RECORDING_KINDS = ["server", "mic-denied", "mic-unavailable", "azure", "no-speech", "other-words", "unreadable"] as const;
export type FailedRecordingKind = (typeof FAILED_RECORDING_KINDS)[number];

export interface FailedRecording {
  kind: FailedRecordingKind;
  /** What was to be said; empty for free speech. */
  referenceText: string;
  /** From the tap to the failure: the microphone, the connection and the speech together. */
  seconds: number;
  /** What Azure heard, for `other-words`. */
  heard?: string;
  /** Azure's or the server's error code and message. */
  details?: string;
}

/** One stored line of `failures/YYYY-MM-DD.jsonl`. */
export interface FailedRecordingRecord extends FailedRecording {
  id: string;
  learnerId: string;
  schemaVersion: typeof SCHEMA_VERSION;
  createdAt: string;
}

export const FAILED_RECORDING_LIMITS = { textLength: 2000, detailsLength: 300, seconds: 3600 } as const;

/** Failures in a row on one card of a round after which the round goes on without it. */
export const MAX_FAILED_TRIES = 3;

/** Reads `POST /attempts/failed`. Like Attempts, it takes known fields only, so no audio can be stored. Throws InvalidSubmission. */
export function parseFailedRecording(body: unknown): FailedRecording {
  const { textLength, detailsLength, seconds } = FAILED_RECORDING_LIMITS;
  const raw = object(body, "body", ["kind", "referenceText", "seconds"], ["heard", "details"]);
  return {
    kind: oneOf(raw.kind, "kind", FAILED_RECORDING_KINDS),
    referenceText: text(raw.referenceText, "referenceText", textLength),
    seconds: number(raw.seconds, "seconds", 0, seconds),
    ...(raw.heard === undefined ? {} : { heard: text(raw.heard, "heard", textLength) }),
    ...(raw.details === undefined ? {} : { details: text(raw.details, "details", detailsLength) }),
  };
}
