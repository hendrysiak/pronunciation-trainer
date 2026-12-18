import type { SessionInfo } from "@pronunciation-trainer/core";
import { isAzureUsage } from "./attempts";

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
  const session = readSessionInfo(body);
  if (!session) return { kind: "error", status: res.status };
  return { kind: "signed-in", session };
}

function readSessionInfo(value: unknown): SessionInfo | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  if (typeof v.learnerId !== "string" || typeof v.email !== "string") return null;
  return { learnerId: v.learnerId, email: v.email, azureUsage: isAzureUsage(v.azureUsage) ? v.azureUsage : null };
}

/** Page on the Worker that goes through the Access login and returns to the app. */
export function loginUrl(apiUrl: string): string {
  return new URL("login", withSlash(apiUrl)).href;
}

function withSlash(url: string): string {
  return url.endsWith("/") ? url : `${url}/`;
}
