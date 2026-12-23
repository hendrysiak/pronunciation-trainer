// Counting a state again from the stored records, a step at a time. The caller
// reads the files; what it has read goes in here and the state after it comes out.
// When nothing is left, the state is the one `deriveState` gives. All pure.
import type { Catalogue } from "./content/catalogue";
import type { DiagnosisSummary } from "./diagnosis";
import {
  addSummaries,
  compactDays,
  dayOf,
  KEPT_DAYS,
  newestFirst,
  summarizeDay,
  withDiagnosis,
  type AttemptRecord,
  type LearnerState,
  type Recount,
} from "./records";
import { refreshTargets } from "./targets";

/** The state with these days and diagnoses, and every day it has, marked to be counted again. */
export function startRecount(state: LearnerState, days: readonly string[], diagnoses: readonly string[]): LearnerState {
  const all = newestFirst([...days, ...Object.keys(state.days)]);
  const from = all[0] && dayOf(new Date(Date.parse(`${all[0]}T00:00:00Z`) - (KEPT_DAYS - 1) * 86_400_000));
  const ids = new Set([...state.diagnoses.map((d) => d.id), ...diagnoses]);
  return withRecount(state, { days: all.filter((d) => d >= from!), diagnoses: [...ids], part: null, added: (state.recount?.added ?? 0) + 1 });
}

/** Whether this day still has to be counted: then the recount also counts what is added to it now. */
export function isToRecount(state: LearnerState, day: string): boolean {
  return state.recount?.days.includes(day) ?? false;
}

/** The state after Attempts were added to a day that still has to be counted. */
export function withAdded(state: LearnerState, count: number): LearnerState {
  return state.recount ? { ...state, recount: { ...state.recount, added: state.recount.added + count } } : state;
}

/**
 * The first diagnosis to count is done. `summary` is what its record and its
 * Attempts say; null if there is no record of it, and then it is not listed.
 */
export function withDiagnosisCounted(state: LearnerState, id: string, summary: DiagnosisSummary | null): LearnerState {
  const { recount } = state;
  if (!recount) return state;
  const counted = summary ? withDiagnosis(state, summary) : { ...state, diagnoses: state.diagnoses.filter((d) => d.id !== id) };
  return withRecount(counted, { ...recount, diagnoses: recount.diagnoses.filter((d) => d !== id) });
}

/**
 * More of the first day to count: the records of its next `lines` lines. With
 * `end`, that was the rest of its file, and the day gets its new numbers.
 */
export function withDayPart(state: LearnerState, records: readonly AttemptRecord[], lines: number, end: boolean, catalogue: Catalogue): LearnerState {
  const { recount } = state;
  const day = recount?.days[0];
  if (!recount || day === undefined) return state;
  const more = summarizeDay(records, catalogue);
  const summary = recount.part ? addSummaries(recount.part.summary, more) : more;
  if (!end) return { ...state, recount: { ...recount, part: { lines: (recount.part?.lines ?? 0) + lines, summary } } };
  const { [day]: _, ...others } = state.days;
  const days = summary.attempts > 0 ? compactDays({ ...others, [day]: summary }) : others;
  return withRecount({ ...state, days }, { ...recount, days: recount.days.slice(1), part: null });
}

/**
 * Free Target places filled, but only from complete numbers: a Target stays once
 * it is picked, so none is picked while days are missing from the Error Profile.
 */
export function refreshCounted(state: LearnerState, catalogue: Catalogue, now: Date): LearnerState {
  return state.recount ? state : refreshTargets(state, catalogue, now);
}

function withRecount(state: LearnerState, recount: Recount): LearnerState {
  const { recount: _, ...rest } = state;
  return recount.days.length + recount.diagnoses.length > 0 ? { ...rest, recount } : rest;
}
