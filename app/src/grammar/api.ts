import type {
  CheckAnswer,
  GrammarExercise,
  GrammarPracticeResponse,
  GrammarPracticeSubmission,
  GrammarResponse,
  GrammarTextRequest,
  GrammarVerdict,
  WrittenRung,
} from "@pronunciation-trainer/core";
import { callApi, postJson, type ApiResult } from "../api";

const readGrammar = ({ profile, targets }: Record<string, unknown>): GrammarResponse | null => {
  const p = profile as GrammarResponse["profile"] | null | undefined;
  if (!Array.isArray(p?.entries) || typeof p.from !== "string" || typeof p.to !== "string") return null;
  // A Worker older than the app sends no Targets.
  return { profile: p, targets: Array.isArray(targets) ? targets : [] };
};

/** The Grammar Profile of the last 4 weeks and the Grammar Targets. */
export function loadGrammar(apiUrl: string, fetchFn?: typeof fetch): Promise<ApiResult<GrammarResponse>> {
  return callApi(apiUrl, "GET", "grammar", undefined, readGrammar, fetchFn);
}

/** Has Claude write a session's exercises. */
export function loadExercises(apiUrl: string, code: string, rung: WrittenRung, fetchFn?: typeof fetch): Promise<ApiResult<GrammarExercise[]>> {
  return postJson(apiUrl, "grammar/items", { code, rung }, ({ exercises }) => (Array.isArray(exercises) && exercises.length > 0 ? (exercises as GrammarExercise[]) : null), fetchFn);
}

/** Claude's verdict on a typed answer that the exercise itself cannot settle. */
export function judgeAnswer(apiUrl: string, code: string, exercise: GrammarExercise, answer: string, fetchFn?: typeof fetch): Promise<ApiResult<GrammarVerdict>> {
  const read = ({ verdict }: Record<string, unknown>) => (typeof (verdict as GrammarVerdict | null | undefined)?.correct === "boolean" ? (verdict as GrammarVerdict) : null);
  return postJson(apiUrl, "grammar/answer", { code, exercise, answer }, read, fetchFn);
}

/** Sends a finished session; with the same id it is counted once. */
export function submitGrammarPractice(apiUrl: string, submission: GrammarPracticeSubmission, fetchFn?: typeof fetch): Promise<ApiResult<GrammarPracticeResponse>> {
  return postJson(apiUrl, "grammar/practice", submission, (body) => (body.session && Array.isArray(body.targets) ? (body as unknown as GrammarPracticeResponse) : null), fetchFn);
}

/** Sends a finished Grammar Check; with the same id it is safe to send again. */
export function submitCheck(apiUrl: string, id: string, answers: readonly CheckAnswer[], fetchFn?: typeof fetch): Promise<ApiResult<GrammarResponse>> {
  return postJson(apiUrl, "grammar/check", { id, answers }, readGrammar, fetchFn);
}

/** Has Claude check the grammar of a text; with the same id it is checked and counted once. */
export function analyseText(apiUrl: string, text: GrammarTextRequest, fetchFn?: typeof fetch): Promise<ApiResult<true>> {
  return postJson(apiUrl, "grammar/analyse", text, ({ analysis }) => (analysis ? true : null), fetchFn);
}
