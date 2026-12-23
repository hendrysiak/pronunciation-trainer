import type {
  CheckAnswer,
  ExerciseRung,
  GrammarCheckSubmission,
  GrammarExercise,
  GrammarPracticeResponse,
  GrammarPracticeSubmission,
  GrammarQuestion,
  GrammarRecord,
  GrammarResponse,
  GrammarTargetCheckResponse,
  GrammarTextRequest,
  GrammarUseSubmission,
  GrammarVerdict,
} from "@pronunciation-trainer/core";
import { callApi, postJson, type ApiResult } from "../api";

const readGrammar = ({ profile, targets, parked, start, trend }: Record<string, unknown>): GrammarResponse | null => {
  const p = profile as GrammarResponse["profile"] | null | undefined;
  if (!Array.isArray(p?.entries) || typeof p.from !== "string" || typeof p.to !== "string") return null;
  // A Worker older than the app sends less.
  return {
    profile: p,
    targets: Array.isArray(targets) ? targets : [],
    parked: (parked as GrammarResponse["parked"] | undefined) ?? { consolidating: [], mastered: [], due: [] },
    start: (start as GrammarResponse["start"] | undefined) ?? null,
    trend: (trend as GrammarResponse["trend"] | undefined) ?? { periods: [], total: { points: [], change: null }, items: [] },
  };
};

/** The Grammar Profile of the last 4 weeks and the Grammar Targets. */
export function loadGrammar(apiUrl: string, fetchFn?: typeof fetch): Promise<ApiResult<GrammarResponse>> {
  return callApi(apiUrl, "GET", "grammar", undefined, readGrammar, fetchFn);
}

/** Has Claude write a session's exercises. */
export function loadExercises(apiUrl: string, code: string, rung: ExerciseRung, fetchFn?: typeof fetch): Promise<ApiResult<GrammarExercise[]>> {
  return postJson(apiUrl, "grammar/items", { code, rung }, ({ exercises }) => (Array.isArray(exercises) && exercises.length > 0 ? (exercises as GrammarExercise[]) : null), fetchFn);
}

/** Has Claude write the questions of a session on the last rung. */
export function loadQuestions(apiUrl: string, code: string, fetchFn?: typeof fetch): Promise<ApiResult<GrammarQuestion[]>> {
  return postJson(apiUrl, "grammar/items", { code, rung: "use" }, ({ questions }) => (Array.isArray(questions) && questions.length > 0 ? (questions as GrammarQuestion[]) : null), fetchFn);
}

/** Claude's verdict on an answer that the exercise itself cannot settle; a spoken one is a transcript. */
export function judgeAnswer(apiUrl: string, code: string, exercise: GrammarExercise, answer: string, spoken: boolean, fetchFn?: typeof fetch): Promise<ApiResult<GrammarVerdict>> {
  const read = ({ verdict }: Record<string, unknown>) => (typeof (verdict as GrammarVerdict | null | undefined)?.correct === "boolean" ? (verdict as GrammarVerdict) : null);
  return postJson(apiUrl, "grammar/answer", { code, exercise, answer, ...(spoken ? { spoken } : {}) }, read, fetchFn);
}

/** Sends a finished session; with the same id it is counted once. */
export function submitGrammarPractice(apiUrl: string, submission: GrammarPracticeSubmission | GrammarUseSubmission, fetchFn?: typeof fetch): Promise<ApiResult<GrammarPracticeResponse>> {
  return postJson(apiUrl, "grammar/practice", submission, (body) => (body.session !== undefined && Array.isArray(body.targets) ? (body as unknown as GrammarPracticeResponse) : null), fetchFn);
}

/** Sends a finished Target Check; with the same id it is counted once. */
export function submitTargetCheck(apiUrl: string, submission: GrammarCheckSubmission, fetchFn?: typeof fetch): Promise<ApiResult<GrammarTargetCheckResponse>> {
  return postJson(apiUrl, "grammar/target-checks", submission, (body) => (body.check && Array.isArray(body.targets) ? (body as unknown as GrammarTargetCheckResponse) : null), fetchFn);
}

/** Sends a finished Grammar Check; with the same id it is safe to send again. */
export function submitCheck(apiUrl: string, id: string, answers: readonly CheckAnswer[], fetchFn?: typeof fetch): Promise<ApiResult<GrammarResponse>> {
  return postJson(apiUrl, "grammar/check", { id, answers }, readGrammar, fetchFn);
}

/** Has Claude check the grammar of a text; with the same id it is checked and counted once. Gives every error found. */
export function analyseText(apiUrl: string, text: GrammarTextRequest, fetchFn?: typeof fetch): Promise<ApiResult<GrammarRecord>> {
  return postJson(apiUrl, "grammar/analyse", text, ({ analysis }) => (analysis ? (analysis as GrammarRecord) : null), fetchFn);
}
