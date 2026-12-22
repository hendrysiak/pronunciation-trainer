import type { PracticeResponse, PracticeSubmission } from "@pronunciation-trainer/core";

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
