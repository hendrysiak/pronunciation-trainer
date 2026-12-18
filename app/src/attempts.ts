import type { Activity, Attempt, AzureUsage } from "@pronunciation-trainer/core";

export type SaveResult =
  /** Stored; usage is null if the server could not update its totals. */
  | { kind: "saved"; azureUsage: AzureUsage | null }
  | { kind: "signed-out" }
  | { kind: "unreachable" }
  /** e.g. storage_not_configured, daily_limit, storage_unavailable. */
  | { kind: "error"; status: number; error: string | null };

/**
 * Sends one scored Attempt to the Worker, which stores it in the data repo.
 * Only scores and the transcript go: the audio never leaves the device except
 * to Azure.
 */
export async function saveAttempt(
  apiUrl: string,
  attempt: { activity: Activity; audioSeconds: number; attempt: Attempt },
  fetchFn: typeof fetch = (...args) => fetch(...args),
): Promise<SaveResult> {
  let res: Response;
  try {
    res = await fetchFn(new URL("attempts", apiUrl.endsWith("/") ? apiUrl : `${apiUrl}/`), {
      method: "POST",
      credentials: "include",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ attempts: [attempt] }),
    });
  } catch {
    return { kind: "unreachable" };
  }
  if (res.status === 401 || res.status === 403) return { kind: "signed-out" };
  const body: unknown = await res.json().catch(() => null);
  const fields = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  if (!res.ok) {
    return { kind: "error", status: res.status, error: typeof fields.error === "string" ? fields.error : null };
  }
  return { kind: "saved", azureUsage: isAzureUsage(fields.azureUsage) ? fields.azureUsage : null };
}

export function isAzureUsage(value: unknown): value is AzureUsage {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.month === "string" && typeof v.seconds === "number" && typeof v.limitSeconds === "number";
}

/** Share of the monthly allowance used, from 0 to 1. */
export function usageShare(usage: AzureUsage): number {
  return usage.limitSeconds > 0 ? Math.min(1, usage.seconds / usage.limitSeconds) : 1;
}
