import { PRIORITY_WEIGHT, type Area, type Catalogue, type Measure, type Priority } from "./content/catalogue";
import { addDetections, type ErrorExample } from "./detection";
import { dayOf, type LearnerState } from "./records";

/** Counts for one catalogue item over the natural-speech Attempts in the profile window. */
export interface ItemCounts {
  errors: number;
  opportunities: number;
}

/**
 * Opportunities needed before an item's frequency is trusted enough to enter
 * the Error Profile (spec: "at least about 10"). Grammar items use 5.
 */
export const MIN_OPPORTUNITIES = 10;

/**
 * How often the Learner makes an error, as errors / opportunities.
 * Returns null while there are too few opportunities to say.
 */
export function errorFrequency(
  { errors, opportunities }: ItemCounts,
  minOpportunities: number = MIN_OPPORTUNITIES,
): number | null {
  if (!isCount(errors) || !isCount(opportunities) || errors > opportunities) {
    throw new RangeError(
      `Invalid counts: ${errors} errors out of ${opportunities} opportunities`,
    );
  }
  if (opportunities === 0 || opportunities < minOpportunities) return null;
  return errors / opportunities;
}

function isCount(n: number): boolean {
  return Number.isInteger(n) && n >= 0;
}

/** The Error Profile looks at natural-speech Attempts from this many days, today included. */
export const PROFILE_WINDOW_DAYS = 28;

/** First and last UTC day of the window that ends today, `YYYY-MM-DD`. */
export function profileWindow(now: Date): { from: string; to: string } {
  const to = dayOf(now);
  return { from: dayOf(new Date(Date.parse(`${to}T00:00:00Z`) - (PROFILE_WINDOW_DAYS - 1) * 86_400_000)), to };
}

/** One catalogue item in the Error Profile. */
export interface ProfileEntry {
  code: string;
  title: string;
  area: Area;
  priority: Priority;
  measure: Measure;
  errors: number;
  opportunities: number;
  /** errors / opportunities; null while there is not enough data. */
  frequency: number | null;
  /** Priority weight × frequency, the order of the profile; null while there is not enough data. */
  weight: number | null;
  /** The latest errors, to show what was expected and what Azure heard. */
  examples: ErrorExample[];
}

export interface ErrorProfile {
  /** First and last UTC day of the window, `YYYY-MM-DD`. */
  from: string;
  to: string;
  /** Hard items: measured ones by weight, then those without enough data, in catalogue order. */
  hard: ProfileEntry[];
  /** Indicative Measures, ordered the same way; kept apart and out of hard progress metrics. */
  indicative: ProfileEntry[];
}

/**
 * The Error Profile at `now`: every catalogue item's errors and opportunities
 * over the last 4 weeks of natural speech (diagnoses and Free Practice, as
 * counted per day in the state), ordered by priority × frequency. An item
 * enters the order only after MIN_OPPORTUNITIES; below that it is listed as
 * not enough data. Indicative items are returned separately.
 */
export function errorProfile(catalogue: Catalogue, state: LearnerState, now: Date): ErrorProfile {
  const { from, to } = profileWindow(now);
  const days = Object.keys(state.days)
    .filter((day) => day >= from && day <= to)
    .sort()
    .map((day) => state.days[day]!.items);
  const totals = addDetections(days);

  const entries = catalogue.items.map((item, index): ProfileEntry & { index: number } => {
    const counts = totals[item.code] ?? { errors: 0, opportunities: 0, examples: [] };
    const frequency = errorFrequency(counts);
    return {
      index,
      code: item.code,
      title: item.title,
      area: item.area,
      priority: item.priority,
      measure: item.measure,
      errors: counts.errors,
      opportunities: counts.opportunities,
      frequency,
      weight: frequency === null ? null : PRIORITY_WEIGHT[item.priority] * frequency,
      examples: counts.examples,
    };
  });
  entries.sort((a, b) => {
    if (a.weight === null || b.weight === null) return a.weight === b.weight ? a.index - b.index : a.weight === null ? 1 : -1;
    return b.weight - a.weight || a.index - b.index;
  });
  const strip = ({ index: _, ...entry }: ProfileEntry & { index: number }): ProfileEntry => entry;
  return {
    from,
    to,
    hard: entries.filter((e) => e.measure === "hard").map(strip),
    indicative: entries.filter((e) => e.measure === "indicative").map(strip),
  };
}
