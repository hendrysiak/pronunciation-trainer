import type { FeedbackRequest, TipRecord } from "@pronunciation-trainer/core";
import { postJson, type ApiResult } from "../api";

/** Asks Claude for a Polish tip on one recording, or a comment on a finished session. */
export function requestFeedback(apiUrl: string, request: FeedbackRequest, fetchFn?: typeof fetch): Promise<ApiResult<TipRecord>> {
  return postJson(
    apiUrl,
    "feedback",
    request,
    ({ feedback }) => (typeof (feedback as TipRecord | undefined)?.tip === "string" ? (feedback as TipRecord) : null),
    fetchFn,
  );
}
