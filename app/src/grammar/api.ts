import type { CheckAnswer, GrammarProfile, GrammarTextRequest } from "@pronunciation-trainer/core";
import { callApi, postJson, type ApiResult } from "../api";

const readProfile = ({ profile }: Record<string, unknown>): GrammarProfile | null => {
  const p = profile as GrammarProfile | null | undefined;
  return Array.isArray(p?.entries) && typeof p.from === "string" && typeof p.to === "string" ? p : null;
};

/** The Grammar Profile of the last 4 weeks. */
export function loadGrammar(apiUrl: string, fetchFn?: typeof fetch): Promise<ApiResult<GrammarProfile>> {
  return callApi(apiUrl, "GET", "grammar", undefined, readProfile, fetchFn);
}

/** Sends a finished Grammar Check; with the same id it is safe to send again. */
export function submitCheck(apiUrl: string, id: string, answers: readonly CheckAnswer[], fetchFn?: typeof fetch): Promise<ApiResult<GrammarProfile>> {
  return postJson(apiUrl, "grammar/check", { id, answers }, readProfile, fetchFn);
}

/** Has Claude check the grammar of a text; with the same id it is checked and counted once. */
export function analyseText(apiUrl: string, text: GrammarTextRequest, fetchFn?: typeof fetch): Promise<ApiResult<true>> {
  return postJson(apiUrl, "grammar/analyse", text, ({ analysis }) => (analysis ? true : null), fetchFn);
}
