import type { LearnerPhrases, PhraseCheckResponse, PhraseCheckSubmission } from "@pronunciation-trainer/core";
import { callApi, postJson, type ApiResult } from "../api";

const isPhrases = (value: unknown): value is LearnerPhrases => {
  const v = value as Partial<LearnerPhrases> | null | undefined;
  return typeof v === "object" && v !== null && Array.isArray(v.sets) && typeof v.cards === "object" && v.cards !== null;
};
const readPhrases = (fields: Record<string, unknown>) => (isPhrases(fields.phrases) ? fields.phrases : null);

/** The Phrase Sets the Learner has taken, and when each item comes back. */
export function loadPhrases(apiUrl: string, fetchFn?: typeof fetch): Promise<ApiResult<LearnerPhrases>> {
  return callApi(apiUrl, "GET", "phrases", undefined, readPhrases, fetchFn);
}

/** Takes a set; one taken before changes nothing. */
export function takeSet(apiUrl: string, code: string, fetchFn?: typeof fetch): Promise<ApiResult<LearnerPhrases>> {
  return postJson(apiUrl, "phrases/sets", { code }, readPhrases, fetchFn);
}

/** Has Claude check a sentence and sets when the item comes back. Safe to resend: a review id counts once. */
export function checkSentence(apiUrl: string, submission: PhraseCheckSubmission, fetchFn?: typeof fetch): Promise<ApiResult<PhraseCheckResponse>> {
  const read = (fields: Record<string, unknown>) =>
    isPhrases(fields.phrases) && typeof (fields.check as { result?: unknown } | null | undefined)?.result === "string" ? (fields as unknown as PhraseCheckResponse) : null;
  return postJson(apiUrl, "phrases/check", submission, read, fetchFn);
}
