// Targets: the 2–3 Error Catalogue items the Learner works on, picked from
// the Error Profile. This module owns the selection and the stored shape;
// promotion up the Exercise Ladder and Target Checks build on it.
import { catalogueItem, type Catalogue, type Measure } from "./content/catalogue";
import { errorProfile, type ErrorProfile } from "./error-profile";
import type { LearnerState } from "./records";

/** The rungs a Target climbs, in order. */
export const EXERCISE_LADDER = ["minimal-pairs", "reading-aloud", "shadowing", "free-response"] as const;
export type Rung = (typeof EXERCISE_LADDER)[number];

/** At most this many active Targets; selection fills up to it when the profile has enough items. */
export const MAX_ACTIVE_TARGETS = 3;
/** At most this many active Targets with an Indicative Measure, so most practice is measured hard. */
export const MAX_INDICATIVE_TARGETS = 1;
/** Promotion threshold: average phoneme score in a session. Can be overridden per catalogue item. */
export const DEFAULT_THRESHOLD = 80;
/** Lowest and highest threshold the settings accept. */
export const THRESHOLD_RANGE = { min: 50, max: 100 } as const;
/** A Target that failed a check comes back here (spec story 60). */
export const DEMOTED_RUNG: Rung = "reading-aloud";

export interface ActiveTarget {
  code: string;
  rung: Rung;
  /** ISO 8601: when it became active. */
  since: string;
  /** True when it came back after a failed Target Check. */
  demoted: boolean;
  /** Average phoneme score of each Targeted Practice session on the current rung, oldest first. */
  sessionScores: number[];
}

/** A Target outside the active set: demoted and waiting for a place, consolidating or mastered. */
export interface ParkedTarget {
  code: string;
  /** ISO 8601: when it got its current status. */
  since: string;
}

export interface Targets {
  active: ActiveTarget[];
  /** Failed a Target Check and waits for a free place; comes back before any new item. */
  demoted: ParkedTarget[];
  consolidating: ParkedTarget[];
  mastered: ParkedTarget[];
}

/** Learner settings kept in the derived state. */
export interface Settings {
  /** Promotion thresholds by catalogue code, for items where 80 does not fit. */
  thresholds: Record<string, number>;
}

export function noTargets(): Targets {
  return { active: [], demoted: [], consolidating: [], mastered: [] };
}

export function defaultSettings(): Settings {
  return { thresholds: {} };
}

/**
 * The Targets after filling the free places in the active set. Active Targets
 * stay as they are. Demoted Targets come back first, at the reading-aloud
 * rung; then new items from the profile by priority × frequency (only items
 * with enough data and at least one error). At most MAX_INDICATIVE_TARGETS of
 * the active set have an Indicative Measure. Pure: `targets` is not changed.
 */
export function selectTargets(catalogue: Catalogue, profile: ErrorProfile, targets: Targets, now: Date): Targets {
  const since = now.toISOString();
  const active = [...targets.active];
  const demoted: ParkedTarget[] = [];
  const measureOf = (code: string): Measure => catalogueItem(catalogue, code).measure;
  const indicativeCount = () => active.filter((t) => measureOf(t.code) === "indicative").length;
  const fits = (code: string) =>
    active.length < MAX_ACTIVE_TARGETS && (measureOf(code) === "hard" || indicativeCount() < MAX_INDICATIVE_TARGETS);

  for (const waiting of targets.demoted) {
    if (fits(waiting.code)) active.push({ code: waiting.code, rung: DEMOTED_RUNG, since, demoted: true, sessionScores: [] });
    else demoted.push(waiting);
  }

  const taken = new Set([
    ...active.map((t) => t.code),
    ...demoted.map((t) => t.code),
    ...targets.consolidating.map((t) => t.code),
    ...targets.mastered.map((t) => t.code),
  ]);
  const candidates = [...profile.hard, ...profile.indicative]
    .filter((e) => e.weight !== null && e.errors > 0 && !taken.has(e.code))
    .sort((a, b) => b.weight! - a.weight!);
  for (const candidate of candidates) {
    if (fits(candidate.code)) {
      active.push({ code: candidate.code, rung: EXERCISE_LADDER[0], since, demoted: false, sessionScores: [] });
    }
  }

  return { active, demoted, consolidating: [...targets.consolidating], mastered: [...targets.mastered] };
}

/**
 * The state with free Target places filled from the current Error Profile.
 * Nothing is picked before the first completed diagnosis, so a few test
 * recordings cannot choose Targets from a partial picture.
 */
export function refreshTargets(state: LearnerState, catalogue: Catalogue, now: Date): LearnerState {
  if (!state.diagnoses.some((d) => d.completedAt !== null)) return state;
  const targets = selectTargets(catalogue, errorProfile(catalogue, state, now), state.targets, now);
  return { ...state, targets };
}

/** The promotion threshold for a catalogue item. */
export function thresholdFor(settings: Settings, code: string): number {
  return settings.thresholds[code] ?? DEFAULT_THRESHOLD;
}

/** One active Target as the Targets screen shows it. */
export interface TargetView {
  code: string;
  title: string;
  measure: Measure;
  rung: Rung;
  /** 1-based position on the Exercise Ladder. */
  rungNumber: number;
  rungCount: number;
  threshold: number;
  /** The latest session's average phoneme score on this rung; null before the first session. */
  score: number | null;
  since: string;
  demoted: boolean;
}

export function targetViews(catalogue: Catalogue, targets: Targets, settings: Settings): TargetView[] {
  return targets.active.map((t) => {
    const item = catalogueItem(catalogue, t.code);
    return {
      code: t.code,
      title: item.title,
      measure: item.measure,
      rung: t.rung,
      rungNumber: EXERCISE_LADDER.indexOf(t.rung) + 1,
      rungCount: EXERCISE_LADDER.length,
      threshold: thresholdFor(settings, t.code),
      score: t.sessionScores.at(-1) ?? null,
      since: t.since,
      demoted: t.demoted,
    };
  });
}

/** Reads stored Targets; null if they do not fit the catalogue (unknown code or rung, a code twice). */
export function parseTargets(value: unknown, catalogue: Catalogue): Targets | null {
  if (!isRecord(value)) return null;
  const codes = new Set(catalogue.items.map((i) => i.code));
  const seen = new Set<string>();
  const known = (code: unknown): code is string => {
    if (typeof code !== "string" || !codes.has(code) || seen.has(code)) return false;
    seen.add(code);
    return true;
  };
  const parked = (list: unknown): ParkedTarget[] | null => {
    if (!Array.isArray(list)) return null;
    const out: ParkedTarget[] = [];
    for (const t of list) {
      if (!isRecord(t) || !known(t.code) || !isDate(t.since)) return null;
      out.push({ code: t.code, since: t.since });
    }
    return out;
  };
  if (!Array.isArray(value.active)) return null;
  const active: ActiveTarget[] = [];
  for (const t of value.active) {
    if (!isRecord(t) || !known(t.code) || !isDate(t.since) || typeof t.demoted !== "boolean") return null;
    if (!(EXERCISE_LADDER as readonly unknown[]).includes(t.rung)) return null;
    if (!Array.isArray(t.sessionScores) || !t.sessionScores.every(isScore)) return null;
    active.push({ code: t.code, rung: t.rung as Rung, since: t.since, demoted: t.demoted, sessionScores: [...t.sessionScores] });
  }
  const demoted = parked(value.demoted);
  const consolidating = parked(value.consolidating);
  const mastered = parked(value.mastered);
  if (!demoted || !consolidating || !mastered) return null;
  return { active, demoted, consolidating, mastered };
}

/** Reads stored settings; null if a threshold names an unknown item or is out of range. */
export function parseSettings(value: unknown, catalogue: Catalogue): Settings | null {
  if (!isRecord(value) || !isRecord(value.thresholds)) return null;
  const codes = new Set(catalogue.items.map((i) => i.code));
  const thresholds: Record<string, number> = {};
  for (const [code, n] of Object.entries(value.thresholds)) {
    if (!codes.has(code) || typeof n !== "number" || !Number.isFinite(n)) return null;
    if (n < THRESHOLD_RANGE.min || n > THRESHOLD_RANGE.max) return null;
    thresholds[code] = n;
  }
  return { thresholds };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDate(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function isScore(value: unknown): boolean {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100;
}
