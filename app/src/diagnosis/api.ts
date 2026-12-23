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

/** Starts a Pronunciation Diagnosis, or resumes today's unfinished one. `allWords`: a new one says the whole Word List, for a Skills Audit. */
export function startDiagnosis(apiUrl: string, allWords = false, fetchFn: typeof fetch = (...a) => fetch(...a)): Promise<DiagnosisResult> {
  return send(apiUrl, allWords ? "diagnoses?words=all" : "diagnoses", "POST", undefined, fetchFn);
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

/** How long the second try waits: a busy Whisper is usually free again by then. */
const RETRY_MS = 3000;

/**
 * Sends one Fresh Passage recording to Whisper through the Worker, twice at
 * most. False if it could not be checked: the diagnosis goes on without it.
 */
export async function checkFreshChunk(
  apiUrl: string,
  id: string,
  index: number,
  wav: Blob,
  { fetchFn = (...a) => fetch(...a), retryMs = RETRY_MS }: { fetchFn?: typeof fetch; retryMs?: number } = {},
): Promise<boolean> {
  const url = new URL("whisper", apiUrl.endsWith("/") ? apiUrl : `${apiUrl}/`);
  url.search = new URLSearchParams({ diagnosis: id, chunk: String(index) }).toString();
  for (let tries = 1; ; tries++) {
    try {
      const res = await fetchFn(url, {
        method: "POST",
        credentials: "include",
        headers: { Accept: "application/json", "Content-Type": "audio/wav" },
        body: wav,
      });
      if (res.ok) return true;
      // Refused as it is (signed out, limit reached, no Whisper): the same request would be refused again.
      if (res.status < 500 || res.status === 503) return false;
    } catch {
      // Offline for a moment, perhaps.
    }
    if (tries >= 2) return false;
    await new Promise((resolve) => setTimeout(resolve, retryMs));
  }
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
