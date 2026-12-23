import type { AssessmentSubmission, CardSubmission, CheckResponse, CheckSubmission, PracticeResponse, PracticeSubmission, RoundResponse } from "@pronunciation-trainer/core";
import { postJson, type ApiResult } from "../api";

export type PracticeResult =
  | { kind: "ok"; body: PracticeResponse }
  | { kind: "signed-out" }
  | { kind: "unreachable" }
  /** e.g. not_active (409), invalid_session (400), daily_limit (429), storage_unavailable (502). */
  | { kind: "error"; status: number; error: string | null };

/** Sends one finished Targeted Practice session. Safe to resend: the server counts a session id once. */
export async function submitPractice(
  apiUrl: string,
  session: PracticeSubmission,
  fetchFn: typeof fetch = (...a) => fetch(...a),
): Promise<PracticeResult> {
  let res: Response;
  try {
    res = await fetchFn(new URL("practice", apiUrl.endsWith("/") ? apiUrl : `${apiUrl}/`), {
      method: "POST",
      credentials: "include",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(session),
    });
  } catch {
    return { kind: "unreachable" };
  }
  if (res.status === 401 || res.status === 403) return { kind: "signed-out" };
  const json: unknown = await res.json().catch(() => null);
  const fields = typeof json === "object" && json !== null ? (json as Record<string, unknown>) : {};
  if (!res.ok) return { kind: "error", status: res.status, error: typeof fields.error === "string" ? fields.error : null };
  if (typeof fields.session !== "object" || fields.session === null || !Array.isArray(fields.targets)) {
    return { kind: "error", status: res.status, error: "unreadable" };
  }
  return { kind: "ok", body: json as PracticeResponse };
}

/** Sends one scored quick round card of a Target. Safe to resend: the server counts a card id once. */
export function submitCard(apiUrl: string, card: CardSubmission, fetchFn?: typeof fetch): Promise<ApiResult<RoundResponse>> {
  return postJson(apiUrl, "practice/cards", card, readRound, fetchFn);
}

/** Ends an indicative Target's session of quick round cards with the self-assessment and Claude's verdict. */
export function submitAssessment(apiUrl: string, assessment: AssessmentSubmission, fetchFn?: typeof fetch): Promise<ApiResult<RoundResponse>> {
  return postJson(apiUrl, "practice/assessment", assessment, readRound, fetchFn);
}

/** Sends one finished Target Check. Safe to resend: the server counts a check id once. */
export function submitCheck(apiUrl: string, check: CheckSubmission, fetchFn?: typeof fetch): Promise<ApiResult<CheckResponse>> {
  return postJson(apiUrl, "practice/checks", check, (fields) => (Array.isArray(fields.targets) ? (fields as unknown as CheckResponse) : null), fetchFn);
}

const readRound = (fields: Record<string, unknown>) => (Array.isArray(fields.targets) ? (fields as unknown as RoundResponse) : null);
