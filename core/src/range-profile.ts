// The Range Profile: how often the Learner had a chance to use each Range
// Catalogue item in conversations, and how often they did. Counted from the
// RangeRecords, one per analysed conversation, so it can be rebuilt from them.
import { dayOf } from "./records";
import { SCHEMA_VERSION } from "./session";

/** A try with a wrong form: the Learner's sentence and the corrected one. */
export interface RangeTry {
  sentence: string;
  corrected: string;
}

/** One item in one conversation. */
export interface ItemUse {
  /** Places where it fitted, correct uses included. A try with a wrong form is not one: it never counts against the Learner. */
  chances: number;
  /** The Learner's sentences that use it correctly. */
  uses: string[];
  tries: RangeTry[];
}

/** By Range Catalogue code; items that never came up are left out. */
export type RangeCounts = Record<string, ItemUse>;

/** A richer version of one of the Learner's sentences, using a Focus Item. */
export interface RangeSuggestion {
  code: string;
  sentence: string;
  richer: string;
  /** What it changes, in Polish. */
  note: string;
}

/** A sentence of the Learner's that uses a Phrase Set item correctly. */
export interface PhraseUse {
  code: string;
  sentence: string;
}

/** One analysed conversation: append-only, never changed after it is written. */
export interface RangeRecord {
  id: string;
  learnerId: string;
  schemaVersion: typeof SCHEMA_VERSION;
  /** When the conversation ended. */
  createdAt: string;
  catalogueVersion: number;
  promptVersion: number;
  model: string;
  /** The Focus Items the conversation carried. */
  carried: string[];
  /** The Focus Items and Acquired Items at that time; the other items were only watched, to pick the next ones. */
  practised: string[];
  items: RangeCounts;
  suggestions: RangeSuggestion[];
  /** Phrase Set items used correctly, each once; the reviews they count as are in the LearnerPhrases. */
  phrases: PhraseUse[];
}

/** One item over all conversations. The dates are the last UTC day of each, `YYYY-MM-DD`. */
export interface ItemTotals {
  chances: number;
  uses: number;
  tries: number;
  lastChance: string | null;
  lastUse: string | null;
  lastTry: string | null;
  /** The Learner's sentence from the last use; null for one counted before sentences were kept, until the profile is rebuilt. */
  lastSentence: string | null;
}

export interface RangeProfile {
  /** By Range Catalogue code. */
  items: Record<string, ItemTotals>;
  /** The latest records counted, so one sent again counts once. */
  counted: string[];
}

/** Records remembered as counted: far more than can wait on a device. */
const MAX_COUNTED = 100;

/** Chances without a single correct use that make an item an avoided one. */
export const AVOIDED_CHANCES = 3;

export const emptyRangeProfile = (): RangeProfile => ({ items: {}, counted: [] });

export function isAvoided({ items }: RangeProfile, code: string): boolean {
  const totals = items[code];
  return totals !== undefined && totals.uses === 0 && totals.chances >= AVOIDED_CHANCES;
}

/** The profile with one more conversation; one already counted changes nothing. Pure. */
export function countRangeRecord(profile: RangeProfile, record: RangeRecord): RangeProfile {
  if (profile.counted.includes(record.id)) return profile;
  const day = dayOf(record.createdAt);
  // A conversation can arrive after a later one.
  const latest = (last: string | null, n: number) => (n > 0 && (last === null || day > last) ? day : last);
  const items = { ...profile.items };
  for (const [code, { chances, uses, tries }] of Object.entries(record.items)) {
    const t = items[code] ?? { chances: 0, uses: 0, tries: 0, lastChance: null, lastUse: null, lastTry: null, lastSentence: null };
    items[code] = {
      chances: t.chances + chances,
      uses: t.uses + uses.length,
      tries: t.tries + tries.length,
      lastChance: latest(t.lastChance, chances),
      lastUse: latest(t.lastUse, uses.length),
      lastTry: latest(t.lastTry, tries.length),
      lastSentence: uses.length > 0 && (t.lastUse === null || day >= t.lastUse) ? uses[0]! : t.lastSentence,
    };
  }
  return { items, counted: [...profile.counted, record.id].slice(-MAX_COUNTED) };
}

/** The profile rebuilt from every record. */
export function deriveRangeProfile(records: readonly RangeRecord[]): RangeProfile {
  const unique = [...new Map(records.map((r) => [r.id, r])).values()];
  return unique.sort((a, b) => a.createdAt.localeCompare(b.createdAt)).reduce(countRangeRecord, emptyRangeProfile());
}

/** Reads a stored record; null if it is not one. One from before Phrase Set items were looked for has none. */
export function parseRangeRecord(value: unknown): RangeRecord | null {
  if (!isRecord(value) || value.schemaVersion !== SCHEMA_VERSION || typeof value.id !== "string" || typeof value.learnerId !== "string") return null;
  if (typeof value.createdAt !== "string" || Number.isNaN(Date.parse(value.createdAt))) return null;
  if (!isTexts(value.carried) || !isTexts(value.practised) || !isRecord(value.items)) return null;
  const items = Object.values(value.items).every(
    (i) => isRecord(i) && isCount(i.chances) && isTexts(i.uses) && Array.isArray(i.tries) && i.tries.every((t) => hasTexts(t, ["sentence", "corrected"])),
  );
  const suggestions = Array.isArray(value.suggestions) && value.suggestions.every((s) => hasTexts(s, ["code", "sentence", "richer", "note"]));
  const { phrases = [] } = value;
  const uses = Array.isArray(phrases) && phrases.every((p) => hasTexts(p, ["code", "sentence"]));
  return items && suggestions && uses ? ({ ...value, phrases } as unknown as RangeRecord) : null;
}

/** Reads a stored profile; null if it is not one. One from before sentences were kept has none. */
export function parseRangeProfile(value: unknown): RangeProfile | null {
  if (!isRecord(value) || !isRecord(value.items) || !isTexts(value.counted)) return null;
  const textOrNull = (v: unknown) => v === null || typeof v === "string";
  const items = Object.entries(value.items).map(([code, t]) => [code, isRecord(t) ? { ...t, lastSentence: t.lastSentence ?? null } : t] as const);
  const valid = items.every(
    ([, t]) => isRecord(t) && isCount(t.chances) && isCount(t.uses) && isCount(t.tries) && textOrNull(t.lastChance) && textOrNull(t.lastUse) && textOrNull(t.lastTry) && textOrNull(t.lastSentence),
  );
  return valid ? ({ items: Object.fromEntries(items), counted: value.counted } as RangeProfile) : null;
}

const isCount = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0;
const isTexts = (value: unknown): value is string[] => Array.isArray(value) && value.every((v) => typeof v === "string");
const hasTexts = (value: unknown, keys: readonly string[]) => isRecord(value) && keys.every((k) => typeof value[k] === "string");

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
