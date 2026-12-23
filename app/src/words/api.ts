import type { LearnerWords, WordReviewResponse, WordReviewSubmission, WordTag } from "@pronunciation-trainer/core";
import { callApi, postJson, type ApiResult } from "../api";

const isWords = (value: unknown): value is LearnerWords => {
  const v = value as Partial<LearnerWords> | null | undefined;
  return typeof v === "object" && v !== null && Array.isArray(v.own) && Array.isArray(v.removed) && typeof v.cards === "object" && v.cards !== null;
};
const readWords = (fields: Record<string, unknown>) => (isWords(fields.words) ? fields.words : null);

/** The Learner's own and removed words, and when each word comes back. */
export function loadWords(apiUrl: string, fetchFn?: typeof fetch): Promise<ApiResult<LearnerWords>> {
  return callApi(apiUrl, "GET", "words", undefined, readWords, fetchFn);
}

export function addWord(apiUrl: string, word: { word: string; tag: WordTag }, fetchFn?: typeof fetch): Promise<ApiResult<LearnerWords>> {
  return postJson(apiUrl, "words", word, readWords, fetchFn);
}

export function removeWord(apiUrl: string, word: string, fetchFn?: typeof fetch): Promise<ApiResult<LearnerWords>> {
  return postJson(apiUrl, "words/remove", { word }, readWords, fetchFn);
}

/** Sends one scored Word List card. Safe to resend: the server counts a review id once. */
export function submitWordReview(apiUrl: string, review: WordReviewSubmission, fetchFn?: typeof fetch): Promise<ApiResult<WordReviewResponse>> {
  return postJson(apiUrl, "words/reviews", review, (fields) => (isWords(fields.words) ? (fields as unknown as WordReviewResponse) : null), fetchFn);
}
