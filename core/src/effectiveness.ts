// The Effectiveness Criterion: whether the errors the Learner worked on became
// rarer than in the Baseline, on texts they have never seen and in free speech,
// and whether an engine they do not train against hears them better.
import { PRIORITY_WEIGHT, type Catalogue } from "./content/catalogue";
import type { DiagnosisSummary } from "./diagnosis";
import type { ItemCounts } from "./error-profile";
import type { Targets } from "./targets";
import { diagnosisTrend, type Change } from "./trend";

const DAY_MS = 86_400_000;
/** The first verdict comes about 3 months after the Baseline, the second after 6; a week's leeway, as audits are not done to the day. */
export const THREE_MONTHS_DAYS = 84;
export const SIX_MONTHS_DAYS = 175;
/** How much rarer the Targets' errors must be after 3 months, and the whole weighted profile after 6. */
export const TARGET_DROP = 0.3;
export const PROFILE_DROP = 0.2;
/** Opportunities needed on each side before a drop is told. */
export const MIN_DROP_OPPORTUNITIES = 10;

/** One error rate in the Baseline and now; `drop` is the share it fell by, below zero when it rose. */
export interface Drop {
  before: number;
  now: number;
  drop: number;
}

export interface Effectiveness {
  /**
   * `too-early`: less than 3 months since the Baseline, or no Baseline or no
   * later diagnosis yet; `no-data`: too little speech to tell.
   */
  verdict: "too-early" | "no-data" | "met" | "not-met";
  /** Which conditions apply; null while it is too early. */
  stage: "3-months" | "6-months" | null;
  /** From the end of the Baseline to the latest diagnosis; null without both. */
  days: number | null;
  /** Error rate of the Targets (3 months) or the priority-weighted profile (6 months). Null: too little speech. */
  fresh: Drop | null;
  freeSpeech: Drop | null;
  /** Whisper's word error rate on the Fresh Passage; `change` says whether it is more than noise. */
  whisper: (Drop & { change: Change | null }) | null;
  /** Mastered Targets made more often than in the Baseline; looked at after 6 months. */
  relapsed: string[];
}

/** Errors in free speech by diagnosis id and catalogue code; the diagnoses' summaries do not hold them. */
export type FreeSpeechCounts = Record<string, Record<string, ItemCounts>>;

/** The diagnoses the criterion compares: the Baseline's two and the latest one, on the newest Diagnostic Passage. Null when there is nothing to compare. */
export function comparedDiagnoses(catalogue: Catalogue, diagnoses: readonly DiagnosisSummary[]): { baseline: DiagnosisSummary[]; latest: DiagnosisSummary; days: number } | null {
  const [series] = diagnosisTrend(catalogue, diagnoses);
  if (!series?.baselineComplete) return null;
  const byId = (id: string) => diagnoses.find((d) => d.id === id)!;
  const baseline = series.diagnoses.filter((d) => d.role === "baseline").map((d) => byId(d.id));
  const last = series.diagnoses.at(-1)!;
  if (last.role !== "later") return null;
  const latest = byId(last.id);
  return { baseline, latest, days: Math.floor((Date.parse(latest.createdAt) - Date.parse(baseline.at(-1)!.createdAt)) / DAY_MS) };
}

/** True when the criterion can be told, so that free speech is worth counting. */
export function effectivenessDue(catalogue: Catalogue, diagnoses: readonly DiagnosisSummary[]): boolean {
  return (comparedDiagnoses(catalogue, diagnoses)?.days ?? 0) >= THREE_MONTHS_DAYS;
}

/**
 * After 3 months: the errors of every Target practised so far are at least 30%
 * rarer than in the Baseline. After 6: the profile weighted by priority is at
 * least 20% lower and no Mastered Target is worse than in the Baseline by more
 * than noise. Both must hold on the Fresh Passage and in free speech, and
 * Whisper's word error rate must be lower too. Indicative items are left out.
 */
export function effectiveness(input: { catalogue: Catalogue; diagnoses: readonly DiagnosisSummary[]; freeSpeech: FreeSpeechCounts; targets: Targets }): Effectiveness {
  const { catalogue, diagnoses, freeSpeech, targets } = input;
  const compared = comparedDiagnoses(catalogue, diagnoses);
  const none = { fresh: null, freeSpeech: null, whisper: null, relapsed: [] };
  if (!compared || compared.days < THREE_MONTHS_DAYS) return { verdict: "too-early", stage: null, days: compared?.days ?? null, ...none };
  const { baseline, latest, days } = compared;
  const stage = days >= SIX_MONTHS_DAYS ? "6-months" : "3-months";

  const hard = catalogue.items.filter((i) => i.measure === "hard");
  const practised = new Set([...targets.active.filter((t) => t.practised > 0), ...targets.demoted, ...targets.consolidating, ...targets.mastered].map((t) => t.code));
  const items = stage === "3-months" ? hard.filter((i) => practised.has(i.code)).map((i) => ({ code: i.code, weight: 1 })) : hard.map((i) => ({ code: i.code, weight: PRIORITY_WEIGHT[i.priority] }));
  const drop = (countsOf: (d: DiagnosisSummary) => Record<string, ItemCounts>) => itemsDrop(items, baseline.map(countsOf), countsOf(latest));
  const fresh = drop((d) => d.results?.fresh ?? {});
  const free = drop((d) => freeSpeech[d.id] ?? {});

  const [series] = diagnosisTrend(catalogue, diagnoses);
  const heard = series!.whisper;
  const last = heard.points.at(-1);
  const whisper = heard.band && last?.rate != null ? { ...dropOf(heard.band.rate, last.rate), change: last.change } : null;
  const relapsed = stage === "3-months" ? [] : series!.items.filter((i) => targets.mastered.some((t) => t.code === i.code) && i.points.at(-1)?.change === "worse").map((i) => i.code);

  const need = stage === "3-months" ? TARGET_DROP : PROFILE_DROP;
  const enough = (d: Drop | null) => d !== null && d.drop >= need - 1e-9;
  // One condition that fails settles it, whatever is missing.
  const failed = (fresh && !enough(fresh)) || (free && !enough(free)) || (whisper && !isLower(whisper)) || relapsed.length > 0;
  const verdict = failed ? "not-met" : fresh && free && whisper ? "met" : "no-data";
  return { verdict, stage, days, fresh, freeSpeech: free, whisper, relapsed };
}

/** Lower than before; no errors before and none now cannot get any better. */
const isLower = ({ before, now }: Drop) => now < before || (before === 0 && now === 0);

const dropOf = (before: number, now: number): Drop => ({ before, now, drop: before === 0 ? (now === 0 ? 0 : -1) : (before - now) / before });

/**
 * The items' weighted error rate before and now. Only items with opportunities
 * on both sides count, each with its share of the later opportunities, so a
 * text that happens to hold more of a hard sound does not look like a change.
 */
function itemsDrop(items: readonly { code: string; weight: number }[], before: readonly Record<string, ItemCounts>[], now: Record<string, ItemCounts>): Drop | null {
  let [was, is, all, opportunitiesBefore, opportunitiesNow] = [0, 0, 0, 0, 0];
  for (const { code, weight } of items) {
    const later = now[code];
    const errors = before.reduce((n, b) => n + (b[code]?.errors ?? 0), 0);
    const opportunities = before.reduce((n, b) => n + (b[code]?.opportunities ?? 0), 0);
    if (!later || later.opportunities === 0 || opportunities === 0) continue;
    opportunitiesBefore += opportunities;
    opportunitiesNow += later.opportunities;
    all += weight * later.opportunities;
    was += weight * later.opportunities * (errors / opportunities);
    is += weight * later.errors;
  }
  if (Math.min(opportunitiesBefore, opportunitiesNow) < MIN_DROP_OPPORTUNITIES) return null;
  return dropOf(was / all, is / all);
}
