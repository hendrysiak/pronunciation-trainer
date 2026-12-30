import { FAILED_RECORDING_LIMITS, type FailedRecording } from "@pronunciation-trainer/core";
import { postJson } from "../api";
import { ScoreError, type ScoreFailure, type Scorer } from "./scorer";

/** What is kept of a failure; null when the server cannot be told, because it is the one not reached. */
export function failedRecording(failure: ScoreFailure, referenceText: string, seconds: number): FailedRecording | null {
  if (failure.kind === "signed-out" || failure.kind === "unreachable") return null;
  const { textLength, detailsLength, seconds: longest } = FAILED_RECORDING_LIMITS;
  const details =
    failure.kind === "azure"
      ? `${failure.code}: ${failure.details}`
      : failure.kind === "server"
        ? `${failure.status} ${failure.error ?? ""}`.trim()
        : failure.kind === "unreadable"
          ? failure.details
          : null;
  return {
    kind: failure.kind,
    referenceText: referenceText.slice(0, textLength),
    seconds: Math.min(longest, Math.round(seconds * 10) / 10),
    ...(failure.kind === "other-words" ? { heard: failure.heard.slice(0, textLength) } : {}),
    // The SDK's messages can hold the connection's address with its parameters.
    ...(details === null ? {} : { details: details.replace(/wss?:\/\/\S+/g, "<address>").slice(0, detailsLength) }),
  };
}

/** Stores the reason of a failure in the data repo. The Learner is not told when that fails. */
export function sendFailure(apiUrl: string, failed: FailedRecording, fetchFn?: typeof fetch): void {
  void postJson(apiUrl, "attempts/failed", failed, () => true, fetchFn);
}

/** The same scorer, telling `report` about every recording that got no score. A cancelled one is not a failure. */
export function withFailureLog(scorer: Scorer, report: (failed: FailedRecording) => void, now: () => number = Date.now): Scorer {
  async function logged<T>(referenceText: string, run: () => Promise<T>): Promise<T> {
    const started = now();
    try {
      return await run();
    } catch (error) {
      if (error instanceof ScoreError) {
        const failed = failedRecording(error.failure, referenceText, (now() - started) / 1000);
        if (failed) report(failed);
      }
      throw error;
    }
  }
  return {
    score: (referenceText, signal, options) => logged(referenceText, () => scorer.score(referenceText, signal, options)),
    scoreFreeSpeech: (options) => logged("", () => scorer.scoreFreeSpeech(options)),
  };
}
