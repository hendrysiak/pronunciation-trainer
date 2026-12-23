// How diagnoses compare: the Baseline and its noise band, the trend of later
// diagnoses against it, and when the next diagnosis is due.
import type { Catalogue, Measure } from "./content/catalogue";
import type { DiagnosisAnswers, DiagnosisSummary } from "./diagnosis";
import { addDetections, detectErrors, type Detections } from "./detection";
import { MIN_OPPORTUNITIES, type ItemCounts } from "./error-profile";
import { dayOf, type AttemptRecord } from "./records";

/** Errors and opportunities per catalogue code in one completed diagnosis; items without opportunities are left out. */
export interface DiagnosisResults {
  /** The Diagnostic Passage, the Fresh Passage and free speech together. */
  items: Record<string, ItemCounts>;
  /** The Fresh Passage alone. */
  fresh: Record<string, ItemCounts>;
}

/**
 * What a diagnosis measured, from its Attempts. The Word List words are left
 * out: the first diagnosis says all of them and later ones only the active
 * Targets' words, so counting them would show a change where only the words differ.
 */
export function diagnosisResults(attempts: readonly AttemptRecord[], catalogue: Catalogue): DiagnosisResults {
  const compared = attempts.filter((a) => !a.part?.startsWith("words-"));
  return {
    items: countsOf(compared, catalogue),
    fresh: countsOf(compared.filter((a) => a.part?.startsWith("fresh-")), catalogue),
  };
}

function countsOf(attempts: readonly AttemptRecord[], catalogue: Catalogue): Record<string, ItemCounts> {
  const found: Detections = addDetections(
    attempts.map((a) => detectErrors(catalogue, a.attempt, a.annotations ? { annotations: a.annotations } : {})),
  );
  return Object.fromEntries(
    Object.entries(found).map(([code, { errors, opportunities }]) => [code, { errors, opportunities }]),
  );
}

// ---- Baseline and noise ----

/** Opportunities one diagnosis needs before an item's error rate in it is shown and compared. */
export const MIN_DIAGNOSIS_OPPORTUNITIES = MIN_OPPORTUNITIES / 2;

/** Where the Learner started, and how far from it a result can be by chance. */
export interface NoiseBand {
  /** Error rate over both Baseline diagnoses. */
  rate: number;
  /** A change up to this size, either way, is noise. */
  noise: number;
}

export type Change = "better" | "worse" | "no-change";

/** errors / opportunities; null with too few opportunities to say. */
function errorRate({ errors, opportunities }: ItemCounts): number | null {
  // Whisper can add words, so its errors can outnumber the words of the text.
  return opportunities < MIN_DIAGNOSIS_OPPORTUNITIES ? null : Math.min(1, errors / opportunities);
}

/**
 * The noise band from the two Baseline diagnoses; null if either has too few
 * opportunities. The noise is the difference between the two, but never less
 * than one standard error of such a difference, because two diagnoses can agree
 * by luck, and never less than one error in the smaller of the two.
 */
export function noiseBand(first: ItemCounts, second: ItemCounts): NoiseBand | null {
  const a = errorRate(first);
  const b = errorRate(second);
  if (a === null || b === null) return null;
  const opportunities = first.opportunities + second.opportunities;
  const errors = Math.min(opportunities, first.errors + second.errors);
  return { rate: errors / opportunities, noise: Math.max(Math.abs(a - b), chanceNoise(first, second)) };
}

/** How far two error rates can be apart by chance: one standard error of the difference, and at least one error in the smaller count. */
export function chanceNoise(first: ItemCounts, second: ItemCounts): number {
  const opportunities = first.opportunities + second.opportunities;
  const errors = Math.min(opportunities, first.errors + second.errors);
  // Smoothed, so no errors at all does not mean no noise at all.
  const p = (errors + 1) / (opportunities + 2);
  const chance = Math.sqrt(p * (1 - p) * (1 / first.opportunities + 1 / second.opportunities));
  return Math.max(chance, 1 / Math.min(first.opportunities, second.opportunities));
}

/** A later result against the Baseline; null without a band or with too few opportunities. */
export function classifyChange(band: NoiseBand | null, later: ItemCounts): Change | null {
  const rate = errorRate(later);
  if (!band || rate === null) return null;
  const change = rate - band.rate;
  // The tolerance keeps a change of exactly the noise from tipping over by float rounding.
  if (Math.abs(change) <= band.noise + 1e-9) return "no-change";
  return change < 0 ? "better" : "worse";
}

// ---- Trend ----

/** One measure in one diagnosis. */
export interface TrendPoint extends ItemCounts {
  /** Null with too few opportunities. */
  rate: number | null;
  /** Against the Baseline; null for the diagnoses up to the Baseline and without enough data. */
  change: Change | null;
}

export interface TrendRow {
  band: NoiseBand | null;
  /** One per diagnosis of the series, in order; null when the diagnosis did not measure it. */
  points: (TrendPoint | null)[];
}

export interface TrendDiagnosis {
  id: string;
  /** UTC day, `YYYY-MM-DD`. */
  day: string;
  /** `extra`: done on the same day as the first, so it cannot complete the Baseline. */
  role: "baseline" | "extra" | "later";
  answers: DiagnosisAnswers | null;
}

/** Every completed diagnosis read with one Diagnostic Passage version; versions are never compared. */
export interface TrendSeries {
  passageVersion: number;
  /** True once two diagnoses on different days form the Baseline. */
  baselineComplete: boolean;
  diagnoses: TrendDiagnosis[];
  /** Items with an opportunity in any diagnosis, in catalogue order. */
  items: (TrendRow & { code: string; title: string; measure: Measure })[];
  /** Errors on the Fresh Passage over all hard items. */
  fresh: TrendRow;
  /** Whisper's word error rate on the Fresh Passage. */
  whisper: TrendRow;
}

/** The two diagnoses of the Baseline among a series: the first, and the next one on another day. */
function baselineOf<T extends Pick<DiagnosisSummary, "createdAt">>(series: readonly T[]): { first?: T; second?: T } {
  const [first] = series;
  if (!first) return {};
  const second = series.find((d) => dayOf(d.createdAt) !== dayOf(first.createdAt));
  return second ? { first, second } : { first };
}

function completedOn(diagnoses: readonly DiagnosisSummary[], passageVersion: number): DiagnosisSummary[] {
  return diagnoses
    .filter((d) => d.completedAt !== null && d.passageVersion === passageVersion)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** The trend across completed diagnoses, one series per Diagnostic Passage version, newest version first. */
export function diagnosisTrend(catalogue: Catalogue, diagnoses: readonly DiagnosisSummary[]): TrendSeries[] {
  const versions = [...new Set(diagnoses.filter((d) => d.completedAt !== null).map((d) => d.passageVersion))].sort((a, b) => b - a);
  return versions.map((passageVersion) => {
    const list = completedOn(diagnoses, passageVersion);
    const { first, second } = baselineOf(list);
    const isLater = (d: DiagnosisSummary) => second !== undefined && list.indexOf(d) > list.indexOf(second);

    const row = (measure: (d: DiagnosisSummary) => ItemCounts | null): TrendRow => {
      const start = first && measure(first);
      const again = second && measure(second);
      const band = start && again ? noiseBand(start, again) : null;
      return {
        band,
        points: list.map((d) => {
          const counts = measure(d);
          return counts && { ...counts, rate: errorRate(counts), change: isLater(d) ? classifyChange(band, counts) : null };
        }),
      };
    };

    const hard = catalogue.items.filter((i) => i.measure === "hard").map((i) => i.code);
    return {
      passageVersion,
      baselineComplete: second !== undefined,
      diagnoses: list.map((d) => ({
        id: d.id,
        day: dayOf(d.createdAt),
        role: d === first || d === second ? "baseline" : isLater(d) ? "later" : "extra",
        answers: d.answers,
      })),
      items: catalogue.items
        .filter((i) => list.some((d) => d.results?.items[i.code]))
        .map((i) => ({ code: i.code, title: i.title, measure: i.measure, ...row((d) => d.results?.items[i.code] ?? null) })),
      fresh: row((d) => sum(hard.flatMap((code) => d.results?.fresh[code] ?? []))),
      whisper: row((d) => d.whisper && { errors: d.whisper.errors, opportunities: d.whisper.words }),
    };
  });
}

/** Every hard item of a series together: how often the Learner makes any of the errors that Azure measures reliably. */
export function hardErrorTrend(series: TrendSeries): TrendRow {
  const hard = series.items.filter((i) => i.measure === "hard");
  const counts = series.diagnoses.map((_, n) => sum(hard.flatMap((i) => i.points[n] ?? [])));
  const [first, second] = series.diagnoses.flatMap((d, n) => (d.role === "baseline" ? [counts[n]] : []));
  const band = first && second ? noiseBand(first, second) : null;
  return {
    band,
    points: counts.map(
      (c, n) => c && { ...c, rate: errorRate(c), change: series.diagnoses[n]!.role === "later" ? classifyChange(band, c) : null },
    ),
  };
}

function sum(counts: readonly ItemCounts[]): ItemCounts | null {
  if (counts.length === 0) return null;
  return {
    errors: counts.reduce((n, c) => n + c.errors, 0),
    opportunities: counts.reduce((n, c) => n + c.opportunities, 0),
  };
}

// ---- Reminder ----

/** After the Baseline, a diagnosis is due this many days after the last one. */
export const DIAGNOSIS_INTERVAL_DAYS = 28;

export interface NextDiagnosis {
  /** `first` and `second` form the Baseline; `regular` ones follow every 4 weeks. */
  kind: "first" | "second" | "regular";
  /** The first UTC day it can be done for that purpose, `YYYY-MM-DD`. */
  dueOn: string;
  /** True from `dueOn` on. */
  due: boolean;
  /** True for the first diagnosis on a changed Diagnostic Passage: it starts a new Baseline. */
  newPassage: boolean;
}

/** Which diagnosis comes next with the current Diagnostic Passage, and from which day. */
export function nextDiagnosis(diagnoses: readonly DiagnosisSummary[], passageVersion: number, now: Date): NextDiagnosis {
  const today = dayOf(now);
  const list = completedOn(diagnoses, passageVersion);
  const { first, second } = baselineOf(list);
  if (!first) {
    return { kind: "first", dueOn: today, due: true, newPassage: diagnoses.some((d) => d.completedAt !== null) };
  }
  const kind = second ? "regular" : "second";
  const dueOn = second ? addDays(dayOf(list.at(-1)!.createdAt), DIAGNOSIS_INTERVAL_DAYS) : addDays(dayOf(first.createdAt), 1);
  return { kind, dueOn, due: today >= dueOn, newPassage: false };
}

/** The UTC day `days` after `day`, both `YYYY-MM-DD`. */
export function addDays(day: string, days: number): string {
  return dayOf(new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000));
}
