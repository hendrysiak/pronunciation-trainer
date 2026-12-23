import type { ExplanationSubmission, GuessResponse, LearnerSpeaking, RegisterResponse, TellingSubmission, VersionsSubmission } from "@pronunciation-trainer/core";
import { callApi, postJson, type ApiResult } from "../api";

const isSpeaking = (value: unknown): value is LearnerSpeaking => {
  const v = value as Partial<LearnerSpeaking> | null | undefined;
  const isMap = (m: unknown) => typeof m === "object" && m !== null;
  return typeof v === "object" && v !== null && Array.isArray(v.stories) && isMap(v.situations) && isMap(v.cards);
};
const readSpeaking = (fields: Record<string, unknown>) => (isSpeaking(fields.speaking) ? fields.speaking : null);

/** What the Learner has done of Three Ways, Retelling and Without the Word. */
export function loadSpeaking(apiUrl: string, fetchFn?: typeof fetch): Promise<ApiResult<LearnerSpeaking>> {
  return callApi(apiUrl, "GET", "speaking", undefined, readSpeaking, fetchFn);
}

/** Keeps the pace of one telling. Safe to resend: a telling's id counts once. */
export function saveTelling(apiUrl: string, telling: TellingSubmission, fetchFn?: typeof fetch): Promise<ApiResult<LearnerSpeaking>> {
  return postJson(apiUrl, "stories/tellings", telling, readSpeaking, fetchFn);
}

/** Has Claude comment on the tone of the three versions. */
export function commentVersions(apiUrl: string, versions: VersionsSubmission, fetchFn?: typeof fetch): Promise<ApiResult<RegisterResponse>> {
  return postJson(apiUrl, "register/comment", versions, (fields) => (Array.isArray(fields.comments) ? (fields as unknown as RegisterResponse) : null), fetchFn);
}

/** Has Claude guess the word from what was said. */
export function guessWord(apiUrl: string, explanation: ExplanationSubmission, fetchFn?: typeof fetch): Promise<ApiResult<GuessResponse>> {
  const read = (fields: Record<string, unknown>) =>
    typeof fields.guess === "string" && typeof fields.guessed === "boolean" && Array.isArray(fields.banned) ? (fields as unknown as GuessResponse) : null;
  return postJson(apiUrl, "words/guess", explanation, read, fetchFn);
}
