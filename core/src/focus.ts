// Range practice: which phrases and structures of the Range Catalogue the
// Learner works on now (Focus Items), how many at once (the Range Pace), and
// which of them a conversation carries. Until their use is analysed, items
// rotate weekly and the pace changes only by hand.
import { RANGE_KINDS, type RangeCatalogue, type RangeItem, type RangeKind } from "./content/range";
import { dayOf, InvalidSubmission } from "./records";
import { SCHEMA_VERSION } from "./session";

export const RANGE_PACE = { min: 1, max: 6, start: 2 } as const;
/** More would crowd out natural talk. */
export const MAX_CONVERSATION_FOCUS = 3;
/** Days after which an item that conversations carried makes room for the next one. */
export const ROTATION_DAYS = 7;
const DAY_MS = 86_400_000;

export interface FocusItem {
  code: string;
  /** When it became a Focus Item. */
  since: string;
  /** When the Learner finished its card; null while it is new. */
  introducedAt: string | null;
  /** When a conversation last carried it. */
  lastCarriedAt: string | null;
}

/** One document in the data repo. */
export interface LearnerRange {
  learnerId: string;
  schemaVersion: typeof SCHEMA_VERSION;
  pace: number;
  focus: FocusItem[];
  /**
   * The end of the queue: codes that were swapped or have had their week, the
   * first to come back first. Items not listed wait in catalogue order before them.
   */
  deferred: string[];
}

/** What picking an item depends on. */
export interface PickContext {
  catalogue: RangeCatalogue;
  now: Date;
  /** Grammar Catalogue codes of the active Grammar Targets: an item on the same form waits. */
  activeGrammar?: readonly string[];
}

/** What the app shows. */
export interface RangeView {
  pace: number;
  focus: { item: RangeItem; isNew: boolean }[];
  /** Codes the next conversation carries. */
  conversation: string[];
  canTakeExtra: boolean;
}

export function emptyRange(learnerId: string): LearnerRange {
  return { learnerId, schemaVersion: SCHEMA_VERSION, pace: RANGE_PACE.start, focus: [], deferred: [] };
}

/** The range as it stands now: items that had their week go to the end of the queue and free places are filled. Pure. */
export function refreshRange(range: LearnerRange, context: PickContext): LearnerRange {
  const known = new Set(context.catalogue.items.map((i) => i.code));
  const today = Date.parse(dayOf(context.now));
  const done = (f: FocusItem) => f.lastCarriedAt !== null && today - Date.parse(dayOf(f.since)) >= ROTATION_DAYS * DAY_MS;
  const current = range.focus.filter((f) => known.has(f.code));
  let next: LearnerRange = {
    ...range,
    focus: current.filter((f) => !done(f)),
    deferred: [...range.deferred.filter((c) => known.has(c)), ...current.filter(done).map((f) => f.code)],
  };
  while (next.focus.length < next.pace) {
    const picked = pick(next, context);
    if (!picked) break;
    next = withPicked(next, picked, next.focus.length, context.now);
  }
  return next;
}

/** The next item: of the kind with fewer Focus Items (or, if equal, the one that has had fewer turns), then first in the queue. */
function pick(range: LearnerRange, { catalogue, activeGrammar = [] }: PickContext): RangeItem | null {
  const focus = new Set(range.focus.map((f) => f.code));
  const deferred = new Map(range.deferred.map((code, i) => [code, i]));
  const queue = catalogue.items
    .filter((i) => !focus.has(i.code) && !(i.grammarCode && activeGrammar.includes(i.grammarCode)))
    // Stable: items never deferred keep their catalogue order, in front.
    .sort((a, b) => (deferred.get(a.code) ?? -1) - (deferred.get(b.code) ?? -1));
  const count = (kind: RangeKind, among: { has(code: string): boolean }) => catalogue.items.filter((i) => i.kind === kind && among.has(i.code)).length;
  const [first, second] = RANGE_KINDS;
  const lead = count(first, focus) - count(second, focus) || count(first, deferred) - count(second, deferred);
  const wanted = lead === 0 ? queue[0]?.kind : lead > 0 ? second : first;
  return queue.find((i) => i.kind === wanted) ?? queue[0] ?? null;
}

function withPicked(range: LearnerRange, { code }: RangeItem, at: number, now: Date): LearnerRange {
  const item: FocusItem = { code, since: now.toISOString(), introducedAt: null, lastCarriedAt: null };
  return { ...range, focus: [...range.focus.slice(0, at), item, ...range.focus.slice(at)], deferred: range.deferred.filter((c) => c !== code) };
}

/** Puts a Focus Item at the end of the queue and the next one in its place; an item not in focus changes nothing. Pure. */
export function swapFocusItem(range: LearnerRange, code: string, context: PickContext): LearnerRange {
  const at = range.focus.findIndex((f) => f.code === code);
  if (at < 0) return range;
  const without: LearnerRange = { ...range, focus: range.focus.filter((_, i) => i !== at), deferred: [...range.deferred, code] };
  const picked = pick(without, context);
  return picked && picked.code !== code ? withPicked(without, picked, at, context.now) : range;
}

/**
 * Sets the pace (1 to 6). When it goes down, items already carried or
 * introduced stay first; the others keep their turn in the queue. Free places
 * are filled by `refreshRange`. Pure.
 */
export function setRangePace(range: LearnerRange, pace: number): LearnerRange {
  const progress = (f: FocusItem) => (f.lastCarriedAt ? 2 : 0) + (f.introducedAt ? 1 : 0);
  const kept = new Set([...range.focus].sort((a, b) => progress(b) - progress(a)).slice(0, pace));
  return { ...range, pace, focus: range.focus.filter((f) => kept.has(f)) };
}

/** One item more than the pace, once: its place is not filled again. Pure. */
export function takeExtraItem(range: LearnerRange, context: PickContext): LearnerRange {
  const picked = canTakeExtra(range) ? pick(range, context) : null;
  return picked ? withPicked(range, picked, range.focus.length, context.now) : range;
}

const canTakeExtra = (range: LearnerRange) => range.focus.length <= range.pace;

/** Notes that the Learner has finished a new item's card. Pure. */
export function introduceFocusItem(range: LearnerRange, code: string, now: Date): LearnerRange {
  return { ...range, focus: range.focus.map((f) => (f.code === code && !f.introducedAt ? { ...f, introducedAt: now.toISOString() } : f)) };
}

/** The codes a conversation carries now: at most 3, the least recently carried first. */
export function conversationFocus(range: LearnerRange): string[] {
  return [...range.focus]
    .sort((a, b) => (a.lastCarriedAt ?? "").localeCompare(b.lastCarriedAt ?? ""))
    .slice(0, MAX_CONVERSATION_FOCUS)
    .map((f) => f.code);
}

/** Notes that a conversation carried these items. Pure. */
export function carryFocusItems(range: LearnerRange, codes: readonly string[], now: Date): LearnerRange {
  return { ...range, focus: range.focus.map((f) => (codes.includes(f.code) ? { ...f, lastCarriedAt: now.toISOString() } : f)) };
}

export function rangeView(range: LearnerRange, catalogue: RangeCatalogue): RangeView {
  return {
    pace: range.pace,
    focus: range.focus.flatMap((f) => {
      const item = catalogue.items.find((i) => i.code === f.code);
      return item ? [{ item, isNew: f.introducedAt === null }] : [];
    }),
    conversation: conversationFocus(range),
    canTakeExtra: canTakeExtra(range),
  };
}

/** Body of `POST /range/pace`: `{ pace }` from 1 to 6, or `{ extra: true }`. Throws InvalidSubmission. */
export function parsePaceRequest(body: unknown): { pace: number } | { extra: true } {
  if (isRecord(body) && Object.keys(body).length === 1) {
    if (body.extra === true) return { extra: true };
    if (isPace(body.pace)) return { pace: body.pace };
  }
  throw new InvalidSubmission("body", `needs a pace from ${RANGE_PACE.min} to ${RANGE_PACE.max}, or extra: true`);
}

/** Reads a stored range; null if it is not one, so the caller never writes over it. */
export function parseRange(value: unknown): LearnerRange | null {
  if (!isRecord(value) || value.schemaVersion !== SCHEMA_VERSION || typeof value.learnerId !== "string" || !isPace(value.pace)) return null;
  if (!Array.isArray(value.focus) || !Array.isArray(value.deferred)) return null;
  const date = (v: unknown) => typeof v === "string" && !Number.isNaN(Date.parse(v));
  const focus = value.focus.every(
    (f: unknown) =>
      isRecord(f) &&
      typeof f.code === "string" &&
      date(f.since) &&
      (f.introducedAt === null || date(f.introducedAt)) &&
      (f.lastCarriedAt === null || date(f.lastCarriedAt)),
  );
  return focus && value.deferred.every((c: unknown) => typeof c === "string") ? (value as unknown as LearnerRange) : null;
}

function isPace(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= RANGE_PACE.min && (value as number) <= RANGE_PACE.max;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
