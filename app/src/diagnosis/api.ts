import type { AttemptSubmission, DiagnosisAnswers, DiagnosisPart, DiagnosisResponse } from "@pronunciation-trainer/core";

export type DiagnosisResult =
  | { kind: "ok"; body: DiagnosisResponse }
  | { kind: "signed-out" }
  | { kind: "unreachable" }
  /** e.g. already_done, expired, incomplete (409), daily_limit (429), storage_unavailable (502). */
  | { kind: "error"; status: number; error: string | null };

export type DiagnosisChange =
  | { part: DiagnosisPart; attempts: AttemptSubmission[] }
  | { answers: DiagnosisAnswers }
  | { complete: true };

/** Starts a Pronunciation Diagnosis, or resumes today's unfinished one. */
export function startDiagnosis(apiUrl: string, fetchFn: typeof fetch = (...a) => fetch(...a)): Promise<DiagnosisResult> {
  return send(apiUrl, "diagnoses", "POST", undefined, fetchFn);
}

/** Records a part with its scored Attempts, the two answers, or the end of the diagnosis. */
export function updateDiagnosis(
  apiUrl: string,
  id: string,
  change: DiagnosisChange,
  fetchFn: typeof fetch = (...a) => fetch(...a),
): Promise<DiagnosisResult> {
  return send(apiUrl, `diagnoses/${encodeURIComponent(id)}`, "PATCH", change, fetchFn);
}

async function send(
  apiUrl: string,
  path: string,
  method: string,
  body: unknown,
  fetchFn: typeof fetch,
): Promise<DiagnosisResult> {
  let res: Response;
  try {
    res = await fetchFn(new URL(path, apiUrl.endsWith("/") ? apiUrl : `${apiUrl}/`), {
      method,
      credentials: "include",
      headers: { Accept: "application/json", ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    return { kind: "unreachable" };
  }
  if (res.status === 401 || res.status === 403) return { kind: "signed-out" };
  const json: unknown = await res.json().catch(() => null);
  const fields = typeof json === "object" && json !== null ? (json as Record<string, unknown>) : {};
  if (!res.ok) return { kind: "error", status: res.status, error: typeof fields.error === "string" ? fields.error : null };
  if (typeof fields.diagnosis !== "object" || fields.diagnosis === null || typeof fields.passage !== "object") {
    return { kind: "error", status: res.status, error: "unreadable" };
  }
  return { kind: "ok", body: json as DiagnosisResponse };
}
