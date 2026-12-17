import type { SessionInfo } from "@pronunciation-trainer/core";

export type SessionState =
  | { kind: "signed-in"; session: SessionInfo }
  | { kind: "signed-out" }
  | { kind: "unreachable" }
  | { kind: "error"; status: number };

/**
 * Asks the Worker who is signed in. The Access cookie for the Worker's domain
 * goes with the request. Without a valid one, Access answers with a redirect to
 * its login page, which the browser blocks as a CORS failure: from here that
 * looks the same as being offline, so both are "unreachable".
 */
export async function loadSession(
  apiUrl: string,
  fetchFn: typeof fetch = fetch,
): Promise<SessionState> {
  let res: Response;
  try {
    res = await fetchFn(new URL("session", withSlash(apiUrl)), {
      credentials: "include",
      headers: { Accept: "application/json" },
    });
  } catch {
    return { kind: "unreachable" };
  }
  if (res.status === 401 || res.status === 403) return { kind: "signed-out" };
  if (!res.ok) return { kind: "error", status: res.status };
  // A proxy or captive portal can answer 200 with an HTML page.
  const body: unknown = await res.json().catch(() => null);
  if (!isSessionInfo(body)) return { kind: "error", status: res.status };
  return { kind: "signed-in", session: body };
}

function isSessionInfo(value: unknown): value is SessionInfo {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.learnerId === "string" && typeof v.email === "string";
}

/** Page on the Worker that goes through the Access login and returns to the app. */
export function loginUrl(apiUrl: string): string {
  return new URL("login", withSlash(apiUrl)).href;
}

function withSlash(url: string): string {
  return url.endsWith("/") ? url : `${url}/`;
}
