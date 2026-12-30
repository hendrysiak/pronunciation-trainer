import type { Attempt, SpokenWord } from "@pronunciation-trainer/core";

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
  /** Azure heard no speech. */
  | { kind: "no-speech" }
  /** Azure heard speech, but none of the sentence. */
  | { kind: "other-words"; heard: string }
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
  /** When each word was said, from the start of the recording; the segments of one free speech share that start. */
  timings: SpokenWord[];
  /** The recording itself, when asked for and the browser could record it. */
  audio?: Blob;
}

/** A scoring engine for one read-aloud recording. Azure now; a local engine is possible later. */
export interface Scorer {
  /** Records from the microphone until the speaker stops or `done` fires, then scores. `signal` cancels. Throws ScoreError. */
  score(
    referenceText: string,
    signal: AbortSignal,
    options?: {
      withAudio?: boolean;
      /** The Learner says they have finished: scoring starts without waiting for a silence. */
      done?: AbortSignal;
      /** Called once the microphone is on. */
      onListening?: () => void;
    },
  ): Promise<Scored>;
  /**
   * Free speech in Azure's unscripted mode: records until `stop` fires or
   * `maxSeconds` pass, then returns one scored segment per phrase Azure
   * recognised (the transcript is each segment's reference). `cancel` throws
   * an AbortError and keeps nothing. Throws ScoreError, no-speech if nothing
   * was recognised.
   */
  scoreFreeSpeech(options: {
    stop: AbortSignal;
    cancel: AbortSignal;
    maxSeconds: number;
    /** What is heard of the current phrase, as it grows, to show the Learner it is listening. */
    onPhrase?: (text: string) => void;
    /** Called once the microphone is on; `maxSeconds` count from here. */
    onListening?: () => void;
  }): Promise<Scored[]>;
}
