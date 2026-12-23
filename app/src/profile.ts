import type { ActiveTarget, DiagnosisSummary, ErrorProfile, NextDiagnosis, ParkedTargets, ProfileEntry, StateResponse, TargetView, TrendSeries } from "@pronunciation-trainer/core";

export type ProfileState =
  | {
      kind: "loaded";
      profile: ErrorProfile;
      targets: TargetView[];
      /** The same Targets as stored, with their latest sessions: what the daily plan is built from. */
      active: ActiveTarget[];
      /** The Targets outside the active ones, and the Target Checks due now. */
      parked: ParkedTargets;
      openDiagnosis: DiagnosisSummary | null;
      keepRecordings: boolean;
      /** Null from a server from before the reminder existed. */
      nextDiagnosis: NextDiagnosis | null;
      trend: TrendSeries[];
    }
  | { kind: "signed-out" }
  | { kind: "unreachable" }
  /** e.g. storage_not_configured (503), storage_unavailable (502). */
  | { kind: "error"; status: number; error: string | null };

/** Reads the current Error Profile, the active Targets and today's open diagnosis from `GET /state`. */
export async function loadProfile(apiUrl: string, fetchFn: typeof fetch = (...args) => fetch(...args)): Promise<ProfileState> {
  let res: Response;
  try {
    res = await fetchFn(new URL("state", apiUrl.endsWith("/") ? apiUrl : `${apiUrl}/`), {
      credentials: "include",
      headers: { Accept: "application/json" },
    });
  } catch {
    return { kind: "unreachable" };
  }
  if (res.status === 401 || res.status === 403) return { kind: "signed-out" };
  const body: unknown = await res.json().catch(() => null);
  const fields = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  if (!res.ok) return { kind: "error", status: res.status, error: typeof fields.error === "string" ? fields.error : null };
  const profile = fields.errorProfile;
  if (!isProfile(profile) || !Array.isArray(fields.targets)) return { kind: "error", status: res.status, error: "unreadable" };
  const open = fields.openDiagnosis;
  const openDiagnosis =
    typeof open === "object" && open !== null && typeof (open as DiagnosisSummary).id === "string" ? (open as DiagnosisSummary) : null;
  // On by default, also with a server from before the setting existed.
  const state = fields.state as StateResponse["state"] | undefined;
  const keepRecordings = state?.settings?.keepRecordings ?? true;
  return {
    kind: "loaded",
    profile,
    targets: fields.targets as TargetView[],
    active: state?.targets?.active ?? [],
    // None from a server from before Target Checks existed.
    parked: (fields.parkedTargets as ParkedTargets | undefined) ?? { waiting: [], consolidating: [], mastered: [], due: [], forStart: [] },
    openDiagnosis,
    keepRecordings,
    nextDiagnosis: (fields.nextDiagnosis as NextDiagnosis | undefined) ?? null,
    trend: Array.isArray(fields.trend) ? (fields.trend as TrendSeries[]) : [],
  };
}

function isProfile(value: unknown): value is ErrorProfile {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.from === "string" && typeof v.to === "string" && isEntries(v.hard) && isEntries(v.indicative);
}

function isEntries(value: unknown): value is ProfileEntry[] {
  return (
    Array.isArray(value) &&
    value.every(
      (e) =>
        typeof e === "object" &&
        e !== null &&
        typeof (e as ProfileEntry).code === "string" &&
        typeof (e as ProfileEntry).opportunities === "number" &&
        Array.isArray((e as ProfileEntry).examples),
    )
  );
}

/** Measured entries (enough opportunities) and the ones still waiting for data, each in profile order. */
export function splitByData(entries: readonly ProfileEntry[]): { measured: ProfileEntry[]; waiting: ProfileEntry[] } {
  return {
    measured: entries.filter((e) => e.frequency !== null),
    waiting: entries.filter((e) => e.frequency === null),
  };
}
