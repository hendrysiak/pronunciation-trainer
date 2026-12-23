// The Grammar Profile over time: how often each error was made in each 4-week
// period, so the Learner sees whether their grammar errors are dropping.
import type { GrammarCatalogue } from "./content/grammar";
import { errorFrequency, PROFILE_WINDOW_DAYS, type ItemCounts } from "./error-profile";
import { GRAMMAR_TREND_PERIODS, MIN_GRAMMAR_OPPORTUNITIES, type LearnerGrammar } from "./grammar";
import { dayOf } from "./records";
import { addDays, chanceNoise, type Change } from "./trend";

export interface GrammarTrendPoint extends ItemCounts {
  /** errors / opportunities; null with fewer than MIN_GRAMMAR_OPPORTUNITIES. */
  rate: number | null;
}

export interface GrammarTrendRow {
  /** One for each period. */
  points: GrammarTrendPoint[];
  /** The current period against the latest earlier one with enough data; null when there is nothing to compare. */
  change: Change | null;
}

export interface GrammarTrend {
  /** First and last UTC day of each period, oldest first; the last one is the Grammar Profile's. Empty before the first data. */
  periods: { from: string; to: string }[];
  /** All items together. */
  total: GrammarTrendRow;
  /** The items with enough data in at least one period, in catalogue order. */
  items: (GrammarTrendRow & { code: string; title: string })[];
}

export function grammarTrend(catalogue: GrammarCatalogue, { days }: Pick<LearnerGrammar, "days">, now: Date): GrammarTrend {
  const today = dayOf(now);
  const all = Array.from({ length: GRAMMAR_TREND_PERIODS }, (_, i) => {
    const to = addDays(today, -(GRAMMAR_TREND_PERIODS - 1 - i) * PROFILE_WINDOW_DAYS);
    return { from: addDays(to, 1 - PROFILE_WINDOW_DAYS), to };
  });
  const first = Object.keys(days).reduce((a, b) => (b < a ? b : a), "9999");
  const periods = all.filter(({ to }) => to >= first);
  const sums = periods.map(({ from, to }) => {
    const sum: Record<string, ItemCounts> = {};
    for (const day in days) {
      if (day < from || day > to) continue;
      for (const [code, { errors, opportunities }] of Object.entries(days[day]!)) {
        const into = (sum[code] ??= { errors: 0, opportunities: 0 });
        into.errors += errors;
        into.opportunities += opportunities;
      }
    }
    return sum;
  });
  const none = { errors: 0, opportunities: 0 };
  const total = sums.map((sum) => Object.values(sum).reduce((a, b) => ({ errors: a.errors + b.errors, opportunities: a.opportunities + b.opportunities }), none));
  return {
    periods,
    total: row(total),
    items: catalogue.items
      .map(({ code, title }) => ({ code, title, ...row(sums.map((sum) => sum[code] ?? none)) }))
      .filter(({ points }) => points.some((p) => p.rate !== null)),
  };
}

function row(counts: readonly ItemCounts[]): GrammarTrendRow {
  const points = counts.map((c): GrammarTrendPoint => ({ ...c, rate: errorFrequency(c, MIN_GRAMMAR_OPPORTUNITIES) }));
  const now = points.at(-1);
  const before = points.slice(0, -1).filter((p) => p.rate !== null).at(-1);
  if (!now || now.rate === null || !before) return { points, change: null };
  const difference = now.rate - before.rate!;
  const change = Math.abs(difference) <= chanceNoise(before, now) ? "no-change" : difference < 0 ? "better" : "worse";
  return { points, change };
}
