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
