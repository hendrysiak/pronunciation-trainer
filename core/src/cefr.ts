// CEFR levels: how a probe climbs and falls through them, what level its answers
// show, and how scores from elsewhere (Azure, EF SET, Claude's rubrics) become one.

export const CEFR_LEVELS = ["A2", "B1", "B2", "C1", "C2"] as const;
/** `A2` stands for A2 or lower: the audit does not look further down. */
export type CefrLevel = (typeof CEFR_LEVELS)[number];

export const CONFIDENCES = ["low", "medium", "high"] as const;
export type Confidence = (typeof CONFIDENCES)[number];

export interface LevelEstimate {
  level: CefrLevel;
  confidence: Confidence;
}

export const levelNumber = (level: CefrLevel): number => CEFR_LEVELS.indexOf(level);

export function isCefrLevel(value: unknown): value is CefrLevel {
  return (CEFR_LEVELS as readonly unknown[]).includes(value);
}

/** The lower of two confidences. */
export function atMost(confidence: Confidence, limit: Confidence): Confidence {
  return CONFIDENCES[Math.min(CONFIDENCES.indexOf(confidence), CONFIDENCES.indexOf(limit))]!;
}

/**
 * The level of several judgements together: their mean, rounded to a level, a
 * tie downwards. The closer the mean is to the border of another level, the
 * lower the confidence. Null without judgements.
 */
export function meanLevel(levels: readonly CefrLevel[]): LevelEstimate | null {
  if (levels.length === 0) return null;
  const mean = levels.reduce((sum, l) => sum + levelNumber(l), 0) / levels.length;
  const nearest = Math.ceil(mean - 0.5);
  const toBorder = 0.5 - Math.abs(mean - nearest);
  return { level: CEFR_LEVELS[nearest]!, confidence: toBorder >= 0.3 ? "high" : toBorder >= 0.15 ? "medium" : "low" };
}

// ---- Adaptive probes ----

/** The levels a probe can ask at. */
export const PROBE_LEVELS = ["B1", "B2", "C1", "C2"] as const satisfies readonly CefrLevel[];
export type ProbeLevel = (typeof PROBE_LEVELS)[number];
export const FIRST_PROBE_LEVEL: ProbeLevel = "B2";

/** Share of right answers in a set that moves a probe a level up; with STEP_DOWN or less it moves down. */
export const STEP_UP = 0.75;
export const STEP_DOWN = 0.5;
/** Share of right answers over all sets of a level that shows the Learner is at it. A guess is right one time in four. */
export const MASTERY = 0.6;
/** A probe that has found the border between two levels ends after this many sets. */
const ENOUGH_SETS = 3;

/** One answered set of questions at one level. */
export interface ProbeSet {
  level: ProbeLevel;
  right: number;
  total: number;
}

/** What one set says: go up, go down, or ask at the same level again. */
function step({ right, total }: ProbeSet): -1 | 0 | 1 {
  const share = right / total;
  return share >= STEP_UP ? 1 : share <= STEP_DOWN ? -1 : 0;
}

/** The level of the next set; null when the probe has ended. */
export function nextProbeLevel(sets: readonly ProbeSet[], maxSets: number): ProbeLevel | null {
  const last = sets.at(-1);
  if (!last) return FIRST_PROBE_LEVEL;
  if (sets.length >= maxSets) return null;
  // Up from the top or down from the bottom: there is nothing more to find.
  const next = PROBE_LEVELS[PROBE_LEVELS.indexOf(last.level) + step(last)];
  if (!next) return null;
  const passed = (level: ProbeLevel) => sets.some((s) => s.level === level && step(s) === 1);
  const failed = (level: ProbeLevel) => sets.some((s) => s.level === level && step(s) === -1);
  const bordered = PROBE_LEVELS.some((level, i) => passed(level) && PROBE_LEVELS[i + 1] !== undefined && failed(PROBE_LEVELS[i + 1]!));
  return bordered && sets.length >= ENOUGH_SETS ? null : next;
}

/**
 * The level a probe's answers show: the highest one with at least MASTERY of
 * all its answers right, else the one below the lowest asked. The confidence is
 * high only when both sides of the border were asked and neither was close.
 * Null before the first set.
 */
export function probeEstimate(sets: readonly ProbeSet[]): LevelEstimate | null {
  if (sets.length === 0) return null;
  const shares = new Map<ProbeLevel, number>();
  for (const level of PROBE_LEVELS) {
    const asked = sets.filter((s) => s.level === level);
    if (asked.length > 0) shares.set(level, asked.reduce((n, s) => n + s.right, 0) / asked.reduce((n, s) => n + s.total, 0));
  }
  const reached = PROBE_LEVELS.filter((l) => (shares.get(l) ?? 0) >= MASTERY).at(-1);
  const lowest = PROBE_LEVELS.find((l) => shares.has(l))!;
  const level = reached ?? CEFR_LEVELS[levelNumber(lowest) - 1]!;
  const at = shares.get(level as ProbeLevel);
  const above = shares.get(CEFR_LEVELS[levelNumber(level) + 1] as ProbeLevel);
  // Nothing is asked below B1 or above C2, so there one side is enough.
  const known = [at, above].filter((s) => s !== undefined);
  const bothSides = (at !== undefined || level === "A2") && (above !== undefined || level === "C2");
  if (!bothSides) return { level, confidence: "low" };
  const margin = Math.min(...known.map((s) => Math.abs(s - MASTERY)));
  const total = sets.reduce((n, s) => n + s.total, 0);
  return { level, confidence: margin >= 0.15 && total >= 12 ? "high" : "medium" };
}

// ---- Scores from elsewhere ----

/**
 * Azure's 0–100 scores of natural speech as a level: the lowest score of each
 * level. Azure measures how close the speech is to General American, not how
 * intelligible it is, and these cut-offs are a starting point nobody has
 * calibrated, so a level from them never gets high confidence.
 */
const AZURE_CUTOFFS: readonly (readonly [number, CefrLevel])[] = [[95, "C2"], [88, "C1"], [78, "B2"], [65, "B1"]];

export function levelFromAzure(score: number): CefrLevel {
  return AZURE_CUTOFFS.find(([from]) => score >= from)?.[1] ?? "A2";
}

/** The bands EF publishes for the EF SET: https://www.efset.org/english-score/ (checked 2026-12-23). */
export function levelFromEfSet(score: number): CefrLevel {
  return score >= 71 ? "C2" : score >= 61 ? "C1" : score >= 51 ? "B2" : score >= 41 ? "B1" : "A2";
}
