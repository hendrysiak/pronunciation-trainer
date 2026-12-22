import type { Turn } from "@pronunciation-trainer/core";
import { postJson, type ApiResult } from "../api";

/** Asks for the partner's next line; `history` ends with what the Learner just said. */
export function nextLine(apiUrl: string, scenarioId: string, history: Turn[], fetchFn?: typeof fetch): Promise<ApiResult<string>> {
  return postJson(apiUrl, "conversation/turn", { scenarioId, history }, ({ line }) => (typeof line === "string" ? line : null), fetchFn);
}
