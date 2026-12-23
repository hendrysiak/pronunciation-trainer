// Targets: the 2–3 Error Catalogue items the Learner works on, picked from
// the Error Profile. This module owns the selection and the stored shape;
// promotion up the Exercise Ladder is here too; Target Checks are in target-checks.ts.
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
  /** The latest Targeted Practice sessions, oldest first, at most MAX_TARGET_SESSIONS. */
  sessions: TargetSession[];
  /** Every session ever recorded for it, never cut: where the next session's cards start. */
  practised: number;
  /** Quick round cards on the current rung that do not make a full session yet. */
  open?: OpenSession;
}

/**
 * Quick round cards added up until there are as many as in a practice session;
 * then they count as one session. A short round is never lost this way, and a
 * single good card never counts as a whole session.
 */
export interface OpenSession {
  cards: number;
  /** Id of the latest card, so one sent again is counted once. */
  lastCard: string;
  /** Sum and number of the scores of the item's phonemes. */
  scoreSum: number;
  scoreCount: number;
  /** What the item's detector found: the supporting indicator of an indicative item. */
  errors: number;
  opportunities: number;
}

/** Self-assessment after an indicative Targeted Practice session. */
export const SELF_ASSESSMENTS = ["good", "ok", "poor"] as const;
export type SelfAssessment = (typeof SELF_ASSESSMENTS)[number];

/** Sessions kept per active Target: enough to tell a stuck Target (spec story 73), small enough for the state file. */
export const MAX_TARGET_SESSIONS = 20;

/** One Targeted Practice session of an active Target. */
export interface TargetSession {
  /** Chosen by the app, so a resent session is counted once. */
  id: string;
  /** ISO 8601. */
  at: string;
  rung: Rung;
  /** Average score of the item's phonemes in the session; null when it has none (or the item is not phoneme-based). */
  score: number | null;
  /** Indicative items only: the evidence of story 37. */
  indicative?: { selfAssessment: SelfAssessment | null; claudeAgrees: boolean | null; indicator: boolean };
  /** Whether the session counts towards promotion. */
  passed: boolean;
}

/** A Target outside the active set: demoted and waiting for a place, or one of the two below. */
export interface ParkedTarget {
  code: string;
  /** ISO 8601: when it got its current status. */
  since: string;
  /** For a Target that finished the ladder: the session that did it, so a resent one is known. */
  lastSession?: string;
}

export interface ConsolidatingTarget extends ParkedTarget {
  /** Scheduled Target Checks passed so far: the place in CHECK_WEEKS of the next one. */
  passed: number;
  /** ISO 8601: its latest check; the next one is counted from it, or from `since` before the first. */
  checkedAt?: string;
}

export interface MasteredTarget extends ParkedTarget {
  /** ISO 8601: its latest check, at first the one that made it mastered. */
  checkedAt: string;
}

/** One Target Check that gave a result. */
export interface TargetCheck {
  /** Chosen by the app, so a resent check is counted once. */
  id: string;
  code: string;
  /** ISO 8601. */
  at: string;
  /** Average score of the item's phonemes; null for an item that is not phoneme-based. */
  score: number | null;
  passed: boolean;
  /** `active`: a Return Check of an active Target. */
  from: "consolidating" | "mastered" | "active";
  /** `active` from another state comes back at DEMOTED_RUNG, once there is a free place. */
  to: "consolidating" | "mastered" | "active";
}

/** Target Checks kept: months of them, still small in the state file. */
export const MAX_KEPT_CHECKS = 60;

/** The Targets outside the active ones; pronunciation and Grammar Targets share this part of the lifecycle. */
export interface ParkedLists {
  /** Failed a Target Check and waits for a free place; comes back before any new item. */
  demoted: ParkedTarget[];
  consolidating: ConsolidatingTarget[];
  mastered: MasteredTarget[];
  /** The latest Target Checks, oldest first, at most MAX_KEPT_CHECKS. */
  checks: TargetCheck[];
}

export interface Targets extends ParkedLists {
  active: ActiveTarget[];
  /** Codes a Skills Audit chose, which wait for a free place. Missing when there are none. */
  queued?: string[];
}

/** Learner settings kept in the derived state. */
export interface Settings {
  /** Promotion thresholds by catalogue code, for items where 80 does not fit. */
  thresholds: Record<string, number>;
  /** Keep the two Fresh Passage recordings for the optional human rating; false after opting out. */
  keepRecordings: boolean;
}

export function noTargets(): Targets {
  return { active: [], demoted: [], consolidating: [], mastered: [], checks: [] };
}

export function defaultSettings(): Settings {
  return { thresholds: {}, keepRecordings: true };
}

/**
 * The Targets after filling the free places in the active set. Active Targets
 * stay as they are. Demoted Targets come back first, at the reading-aloud
 * rung; then those a Skills Audit chose; then new items from the profile by
 * priority × frequency (only items with enough data and at least one error). At most MAX_INDICATIVE_TARGETS of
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
    if (fits(waiting.code)) active.push({ code: waiting.code, rung: DEMOTED_RUNG, since, demoted: true, sessions: [], practised: 0 });
    else demoted.push(waiting);
  }

  const taken = new Set([
    ...active.map((t) => t.code),
    ...demoted.map((t) => t.code),
    ...targets.consolidating.map((t) => t.code),
    ...targets.mastered.map((t) => t.code),
  ]);
  const start = (code: string) => active.push({ code, rung: EXERCISE_LADDER[0], since, demoted: false, sessions: [], practised: 0 });
  const waiting: string[] = [];
  for (const code of targets.queued ?? []) {
    if (taken.has(code)) continue;
    taken.add(code);
    if (fits(code)) start(code);
    else waiting.push(code);
  }
  const candidates = [...profile.hard, ...profile.indicative]
    .filter((e) => e.weight !== null && e.errors > 0 && !taken.has(e.code))
    .sort((a, b) => b.weight! - a.weight!);
  for (const { code } of candidates) if (fits(code)) start(code);

  const { queued: _, ...rest } = targets;
  return { ...rest, active, demoted, ...(waiting.length > 0 ? { queued: waiting } : {}) };
}

/**
 * The Targets with those a Skills Audit chose first in line for a free place.
 * A Target nobody has practised yet gives its place up to them; one in
 * progress keeps it. Finished or already active ones change nothing. Pure.
 */
export function queueTargets(targets: Targets, chosen: readonly string[]): Targets {
  const active = targets.active.filter((t) => t.practised > 0 || t.open || t.demoted || chosen.includes(t.code));
  const taken = new Set([...active, ...targets.demoted, ...targets.consolidating, ...targets.mastered].map((t) => t.code));
  const queued = [...new Set([...chosen, ...(targets.queued ?? [])])].filter((code) => !taken.has(code));
  const { queued: _, ...rest } = targets;
  return { ...rest, active, ...(queued.length > 0 ? { queued } : {}) };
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

/** Passed sessions in a row on the current rung that move a Target up (spec story 36). */
export const PROMOTION_SESSIONS = 2;

/** Where a session moved its Target; null when it stayed on its rung. */
export type Promotion = { code: string; from: Rung; to: Rung | "consolidating" } | null;

/**
 * Adds a Targeted Practice session to an active Target and promotes it when
 * the last PROMOTION_SESSIONS sessions on its rung all passed: up one rung, or
 * off the top of the ladder into consolidating, which frees its place for the
 * next item from the profile. A session already recorded (same id) changes
 * nothing, so a resent session is counted once. Pure.
 */
export function recordSession(
  targets: Targets,
  code: string,
  session: TargetSession,
  now: Date,
): { targets: Targets; promotion: Promotion } {
  const target = targets.active.find((t) => t.code === code);
  if (!target) throw new Error(`${code} is not an active Target`);
  if (target.sessions.some((s) => s.id === session.id)) return { targets, promotion: null };
  const updated: ActiveTarget = {
    ...target,
    sessions: [...target.sessions, { ...session, rung: target.rung }].slice(-MAX_TARGET_SESSIONS),
    practised: target.practised + 1,
  };
  const replace = (t: ActiveTarget): Targets => ({ ...targets, active: targets.active.map((a) => (a.code === code ? t : a)) });
  if (passedInARow(updated) < PROMOTION_SESSIONS) return { targets: replace(updated), promotion: null };

  const next = EXERCISE_LADDER[EXERCISE_LADDER.indexOf(target.rung) + 1];
  if (next) {
    // Cards of a finished rung say nothing about the next one.
    const { open: _, ...promoted } = updated;
    return { targets: replace({ ...promoted, rung: next }), promotion: { code, from: target.rung, to: next } };
  }
  return {
    targets: {
      ...targets,
      active: targets.active.filter((t) => t.code !== code),
      consolidating: [...targets.consolidating, { code, since: now.toISOString(), lastSession: session.id, passed: 0 }],
    },
    promotion: { code, from: target.rung, to: "consolidating" },
  };
}

function onRung(target: ActiveTarget): TargetSession[] {
  return target.sessions.filter((s) => s.rung === target.rung);
}

function passedInARow(target: ActiveTarget): number {
  const sessions = onRung(target);
  let n = 0;
  for (let i = sessions.length - 1; i >= 0 && sessions[i]!.passed; i--) n++;
  return n;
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
  /** The latest session's average phoneme score on this rung; null before the first scored session. */
  score: number | null;
  /** Passed sessions in a row at the end, on this rung; promotion comes at PROMOTION_SESSIONS. */
  passedInARow: number;
  /** Sessions ever recorded for this Target; the next session's cards start from it. */
  sessionCount: number;
  /** Quick round cards waiting to make a full session on this rung. */
  roundCards: number;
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
      score: [...onRung(t)].reverse().find((x) => x.score !== null)?.score ?? null,
      passedInARow: passedInARow(t),
      sessionCount: t.practised,
      roundCards: t.open?.cards ?? 0,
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
  if (!Array.isArray(value.active)) return null;
  const active: ActiveTarget[] = [];
  for (const t of value.active) {
    if (!isRecord(t) || !known(t.code) || !isDate(t.since) || typeof t.demoted !== "boolean") return null;
    if (!(EXERCISE_LADDER as readonly unknown[]).includes(t.rung)) return null;
    // Targets stored before sessions were kept have only `sessionScores` (always empty then).
    const sessions = t.sessions === undefined && Array.isArray(t.sessionScores) ? [] : parseSessions(t.sessions);
    if (!sessions) return null;
    const practised = t.practised === undefined ? sessions.length : t.practised;
    if (typeof practised !== "number" || !Number.isInteger(practised) || practised < sessions.length) return null;
    // Cards that do not read are dropped rather than losing every Target.
    const open = parseOpenSession(t.open);
    active.push({ code: t.code, rung: t.rung as Rung, since: t.since, demoted: t.demoted, sessions, practised, ...(open ? { open } : {}) });
  }
  const parked = parseParked(value, known);
  if (!parked) return null;
  // Only an order of preference: codes that do not fit are dropped rather than losing every Target.
  const queued = Array.isArray(value.queued) ? value.queued.filter(known) : [];
  return { active, ...parked, ...(queued.length > 0 ? { queued } : {}) };
}

/** Reads the lists outside the active Targets; null if one does not read. `known` tells whether a code may come (once more). */
export function parseParked(value: Record<string, unknown>, known: (code: unknown) => code is string): ParkedLists | null {
  const parked = (list: unknown): ParkedTarget[] | null => {
    if (!Array.isArray(list)) return null;
    const out: ParkedTarget[] = [];
    for (const t of list) {
      if (!isRecord(t) || !known(t.code) || !isDate(t.since)) return null;
      if (t.lastSession !== undefined && typeof t.lastSession !== "string") return null;
      out.push({ code: t.code, since: t.since, ...(typeof t.lastSession === "string" ? { lastSession: t.lastSession } : {}) });
    }
    return out;
  };
  const demoted = parked(value.demoted);
  const consolidating = parked(value.consolidating);
  const mastered = parked(value.mastered);
  if (!demoted || !consolidating || !mastered) return null;
  // What Target Checks need is newer than the lists: without it, a Target counts as not checked yet.
  const raw = (list: unknown, i: number) => (list as Record<string, unknown>[])[i]!;
  return {
    demoted,
    consolidating: consolidating.map((t, i) => {
      const { passed, checkedAt } = raw(value.consolidating, i);
      return { ...t, passed: Number.isInteger(passed) && (passed as number) >= 0 ? (passed as number) : 0, ...(isDate(checkedAt) ? { checkedAt } : {}) };
    }),
    mastered: mastered.map((t, i) => {
      const { checkedAt } = raw(value.mastered, i);
      return { ...t, checkedAt: isDate(checkedAt) ? checkedAt : t.since };
    }),
    checks: Array.isArray(value.checks) ? value.checks.filter(isTargetCheck).slice(-MAX_KEPT_CHECKS) : [],
  };
}

function isTargetCheck(c: unknown): c is TargetCheck {
  return (
    isRecord(c) &&
    typeof c.id === "string" &&
    typeof c.code === "string" &&
    isDate(c.at) &&
    (c.score === null || isScore(c.score)) &&
    typeof c.passed === "boolean" &&
    isStatus(c.from) &&
    isStatus(c.to)
  );
}

function isStatus(value: unknown): value is TargetCheck["to"] {
  return value === "consolidating" || value === "mastered" || value === "active";
}

function parseOpenSession(value: unknown): OpenSession | null {
  if (!isRecord(value) || typeof value.lastCard !== "string") return null;
  const { cards, scoreSum, scoreCount, errors, opportunities } = value;
  if (![cards, scoreSum, scoreCount, errors, opportunities].every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0)) return null;
  return { cards, lastCard: value.lastCard, scoreSum, scoreCount, errors, opportunities } as OpenSession;
}

function parseSessions(value: unknown): TargetSession[] | null {
  if (!Array.isArray(value)) return null;
  const out: TargetSession[] = [];
  for (const x of value) {
    if (!isRecord(x) || typeof x.id !== "string" || !isDate(x.at) || typeof x.passed !== "boolean") return null;
    if (!(EXERCISE_LADDER as readonly unknown[]).includes(x.rung)) return null;
    if (x.score !== null && !isScore(x.score)) return null;
    let indicative: TargetSession["indicative"];
    if (x.indicative !== undefined) {
      const e = x.indicative;
      if (!isRecord(e) || typeof e.indicator !== "boolean") return null;
      if (e.selfAssessment !== null && !(SELF_ASSESSMENTS as readonly unknown[]).includes(e.selfAssessment)) return null;
      if (e.claudeAgrees !== null && typeof e.claudeAgrees !== "boolean") return null;
      indicative = { selfAssessment: e.selfAssessment as SelfAssessment | null, claudeAgrees: e.claudeAgrees as boolean | null, indicator: e.indicator };
    }
    out.push({
      id: x.id,
      at: x.at,
      rung: x.rung as Rung,
      score: x.score as number | null,
      ...(indicative ? { indicative } : {}),
      passed: x.passed,
    });
  }
  return out.slice(-MAX_TARGET_SESSIONS);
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
  // Settings stored before recordings could be kept have only thresholds.
  const keepRecordings = value.keepRecordings ?? true;
  if (typeof keepRecordings !== "boolean") return null;
  return { thresholds, keepRecordings };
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
