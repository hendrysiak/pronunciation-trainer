import type { Attempt } from "@pronunciation-trainer/core";

/** Why a recording has no score. A failed scoring is shown as one of these, never as a result. */
export type ScoreFailure =
  /** The Worker refused the Access identity. */
  | { kind: "signed-out" }
  /** The Worker did not answer (offline, or the Access sign-in expired). */
  | { kind: "unreachable" }
  /** The Worker answered with an error, e.g. azure_not_configured or azure_unavailable. */
  | { kind: "server"; status: number; error: string | null }
  | { kind: "mic-denied" }
  | { kind: "mic-unavailable" }
  /** Azure cancelled the recognition. */
  | { kind: "azure"; code: string; details: string }
  /** Azure heard no speech, or none of the sentence. */
  | { kind: "no-speech" }
  /** Azure answered with something that is not a score we can read. */
  | { kind: "unreadable"; details: string };

export class ScoreError extends Error {
  constructor(readonly failure: ScoreFailure) {
    super(failure.kind);
    this.name = "ScoreError";
  }
}

export interface Scored {
  attempt: Attempt;
  /** How long audio streamed to Azure, for the monthly usage counter. */
  audioSeconds: number;
  /** Azure's JSON as received, for recording test fixtures. Holds no audio. */
  raw: string;
}

/** A scoring engine for one read-aloud recording. Azure now; a local engine is possible later. */
export interface Scorer {
  /** Records from the microphone until the speaker stops, then scores. Throws ScoreError. */
  score(referenceText: string, signal: AbortSignal): Promise<Scored>;
}
