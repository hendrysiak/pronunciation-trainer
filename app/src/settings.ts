import type { SettingsResponse } from "@pronunciation-trainer/core";

export type SettingsResult =
  | { kind: "saved"; settings: SettingsResponse["settings"] }
  | { kind: "signed-out" }
  | { kind: "unreachable" }
  | { kind: "error"; status: number };

/** Turns the kept recordings on or off; off also deletes the ones kept so far. */
export async function saveKeepRecordings(
  apiUrl: string,
  keepRecordings: boolean,
  fetchFn: typeof fetch = (...a) => fetch(...a),
): Promise<SettingsResult> {
  let res: Response;
  try {
    res = await fetchFn(new URL("settings", apiUrl.endsWith("/") ? apiUrl : `${apiUrl}/`), {
      method: "PATCH",
      credentials: "include",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ keepRecordings }),
    });
  } catch {
    return { kind: "unreachable" };
  }
  if (res.status === 401 || res.status === 403) return { kind: "signed-out" };
  const body = (await res.json().catch(() => null)) as Partial<SettingsResponse> | null;
  if (!res.ok || typeof body?.settings?.keepRecordings !== "boolean") return { kind: "error", status: res.status };
  return { kind: "saved", settings: body.settings };
}
