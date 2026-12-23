import type { LearnerVocabulary, NewVocabularyWord, VocabularyReview } from "@pronunciation-trainer/core";
import { callApi, postJson, type ApiResult } from "../api";

const readVocabulary = ({ vocabulary }: Record<string, unknown>) => {
  const v = vocabulary as Partial<LearnerVocabulary> | null | undefined;
  return typeof v === "object" && v !== null && Array.isArray(v.words) ? (v as LearnerVocabulary) : null;
};

/** The words whose meaning the Learner keeps, and when each comes back. */
export function loadVocabulary(apiUrl: string, fetchFn?: typeof fetch): Promise<ApiResult<LearnerVocabulary>> {
  return callApi(apiUrl, "GET", "vocabulary", undefined, readVocabulary, fetchFn);
}

export function addVocabularyWord(apiUrl: string, word: NewVocabularyWord, fetchFn?: typeof fetch): Promise<ApiResult<LearnerVocabulary>> {
  return postJson(apiUrl, "vocabulary", word, readVocabulary, fetchFn);
}

export function removeVocabularyWord(apiUrl: string, term: string, fetchFn?: typeof fetch): Promise<ApiResult<LearnerVocabulary>> {
  return postJson(apiUrl, "vocabulary/remove", { term }, readVocabulary, fetchFn);
}

/** Sends the Learner's grade of one card. Safe to resend: the server counts a review id once. */
export function submitVocabularyReview(apiUrl: string, review: VocabularyReview, fetchFn?: typeof fetch): Promise<ApiResult<LearnerVocabulary>> {
  return postJson(apiUrl, "vocabulary/reviews", review, readVocabulary, fetchFn);
}
