// Range practice: which phrases and structures of the Range Catalogue the
// Learner works on now (Focus Items), how many at once (the Range Pace), and
// which of them a conversation carries. What the Learner uses in conversations
// moves an item on: acquired, or back to the queue; and it moves the pace.
import { RANGE_KINDS, type RangeCatalogue, type RangeItem, type RangeKind } from "./content/range";
import { MAX_CONVERSATION_FOCUS } from "./openings";
import { dayOf, InvalidSubmission } from "./records";
import { countRangeRecord, emptyRangeProfile, isAvoided, parseRangeProfile, type RangeProfile, type RangeRecord } from "./range-profile";
import { offeredTake, parseTake, type Take } from "./second-take";
import { SCHEMA_VERSION } from "./session";

export const RANGE_PACE = { min: 1, max: 6, start: 2 } as const;
/** Different days with a correct use that make a Focus Item an Acquired Item. */
export const DAYS_TO_ACQUIRE = 2;
/** Different days with a conversation that carried an item, after which one not acquired makes room for the next. */
export const DAYS_IN_FOCUS = 4;
/** Days without a use, despite chances, after which an Acquired Item returns to the queue. */
export const UNUSED_DAYS = 56;
/** How often the pace is looked at, and the days with a conversation it takes to change it. */
export const PACE_REVIEW = { everyDays: 7, talkDays: 2 } as const;
const DAY_MS = 86_400_000;

export interface FocusItem {
  code: string;
  /** When it became a Focus Item. */
  since: string;
  /** When the Learner finished its card; null while it is new. */
  introducedAt: string | null;
  /** When a conversation last carried it. */
  lastCarriedAt: string | null;
  /** Days with an analysed conversation that carried it, `YYYY-MM-DD`. */
  carriedOn: string[];
  /** Days the Learner used it correctly in a conversation. */
  usedOn: string[];
}

export interface AcquiredItem {
  code: string;
  /** The day of the use that completed it, `YYYY-MM-DD`. */
  since: string;
}

/** What the next look at the pace depends on. */
export interface PaceWeek {
  /** Its first day, `YYYY-MM-DD`. */
  from: string;
  /** Days with a conversation. */
  talkDays: string[];
  /** Focus Items acquired. */
  acquired: number;
  /** Whether a Focus Item was used correctly, or had a chance to be. */
  used: boolean;
  chances: boolean;
}

/** Why the pace last changed: items were acquired quickly, none was used despite chances, or the Learner set it. */
export const PACE_REASONS = ["acquired", "not-used", "learner"] as const;

export interface PaceChange {
  /** `YYYY-MM-DD`. */
  on: string;
  reason: (typeof PACE_REASONS)[number];
}

/** One document in the data repo. */
export interface LearnerRange {
  learnerId: string;
  schemaVersion: typeof SCHEMA_VERSION;
  pace: number;
  /** Null while it has not changed, and for a change from before this was noted. */
  paceChange: PaceChange | null;
  focus: FocusItem[];
  /**
   * The end of the queue: codes that were swapped or not acquired in time, the
   * first to come back first. Items not listed wait before them: those the
   * Learner avoids, then in catalogue order.
   */
  deferred: string[];
  acquired: AcquiredItem[];
  /** Null before the first look at the range, and after the Learner set the pace: a new week starts. */
  week: PaceWeek | null;
  /** The latest conversation, while it can have a Second Take. Kept here because its analysis writes this document anyway. */
  take: Take | null;
  /** Derived from the RangeRecords; everything else here are decisions made over time. */
  profile: RangeProfile;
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
  paceChange: PaceChange | null;
  /** `usedDays` of the 2 it takes to acquire it; `sentence` is the Learner's own, from the last correct use. */
  focus: { item: RangeItem; isNew: boolean; usedDays: number; sentence: string | null }[];
  /** The latest first. */
  acquired: { code: string; title: string; since: string; sentence: string | null }[];
  /** Codes the next conversation carries. */
  conversation: string[];
  canTakeExtra: boolean;
  /** The latest conversation, to have once more. */
  take: Take | null;
}

export function emptyRange(learnerId: string): LearnerRange {
  return { learnerId, schemaVersion: SCHEMA_VERSION, pace: RANGE_PACE.start, paceChange: null, focus: [], deferred: [], acquired: [], week: null, take: null, profile: emptyRangeProfile() };
}

/** The range as it stands now: the pace is looked at once a week, unused Acquired Items return to the queue and free places are filled. Pure. */
export function refreshRange(range: LearnerRange, context: PickContext): LearnerRange {
  const known = new Set(context.catalogue.items.map((i) => i.code));
  const today = dayOf(context.now);
  let next: LearnerRange = {
    ...range,
    focus: range.focus.filter((f) => known.has(f.code)),
    deferred: range.deferred.filter((c) => known.has(c)),
    acquired: range.acquired.filter((a) => known.has(a.code) && !isForgotten(range.profile, a, today)),
  };
  if (!next.week || daysBetween(next.week.from, today) >= PACE_REVIEW.everyDays) {
    const pace = next.week ? reviewedPace(next.pace, next.week) : next.pace;
    // Only when it changes: setting it again would take an extra item away.
    if (pace !== next.pace) next = withPace(next, pace, { on: today, reason: pace > next.pace ? "acquired" : "not-used" });
    next = { ...next, week: { from: today, talkDays: [], acquired: 0, used: false, chances: false } };
  }
  while (next.focus.length < next.pace) {
    const picked = pick(next, context);
    if (!picked) break;
    next = withPicked(next, picked, next.focus.length, context.now);
  }
  return next;
}

/** The pace after a week: up when at least half of the Focus Items at once were acquired, down when none was used despite chances. */
function reviewedPace(pace: number, week: PaceWeek): number {
  if (week.talkDays.length < PACE_REVIEW.talkDays) return pace;
  if (week.acquired * 2 >= pace) return Math.min(RANGE_PACE.max, pace + 1);
  return week.chances && !week.used ? Math.max(RANGE_PACE.min, pace - 1) : pace;
}

/** Not used for 8 weeks although it would have fitted since the last use. */
function isForgotten({ items }: RangeProfile, { code, since }: AcquiredItem, today: string): boolean {
  const { lastUse, lastChance } = items[code] ?? { lastUse: null, lastChance: null };
  const last = lastUse !== null && lastUse > since ? lastUse : since;
  return daysBetween(last, today) >= UNUSED_DAYS && lastChance !== null && lastChance > last;
}

const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / DAY_MS;

/**
 * Counts an analysed conversation: the Range Profile, the Focus Items that are
 * now acquired or have had their days, and the week the pace depends on. A
 * record already counted changes nothing. `refreshRange` fills the free places. Pure.
 */
export function recordRangeUse(range: LearnerRange, record: RangeRecord): LearnerRange {
  const profile = countRangeRecord(range.profile, record);
  if (profile === range.profile) return range;
  const day = dayOf(record.createdAt);
  const withDay = (days: string[]) => (days.includes(day) ? days : [...days, day]);
  let used = false;
  let chances = false;
  const focus = range.focus.map((f) => {
    const carried = record.carried.includes(f.code);
    const use = record.items[f.code];
    // A conversation from before it was picked, sent late, is not a try at it.
    if (!carried && record.createdAt < f.since) return f;
    if (use && use.uses.length > 0) used = true;
    if (use && use.chances > 0) chances = true;
    return { ...f, carriedOn: carried ? withDay(f.carriedOn) : f.carriedOn, usedOn: use && use.uses.length > 0 ? withDay(f.usedOn) : f.usedOn };
  });
  const isAcquired = (f: FocusItem) => f.usedOn.length >= DAYS_TO_ACQUIRE;
  const isOver = (f: FocusItem) => !isAcquired(f) && f.carriedOn.length >= DAYS_IN_FOCUS;
  const acquired = focus.filter(isAcquired).map((f) => ({ code: f.code, since: day }));
  const { week } = range;
  return {
    ...range,
    profile,
    focus: focus.filter((f) => !isAcquired(f) && !isOver(f)),
    acquired: [...range.acquired, ...acquired],
    deferred: [...range.deferred, ...focus.filter(isOver).map((f) => f.code)],
    // A conversation from an earlier week, sent late, does not count in this one.
    week:
      week && day >= week.from
        ? { ...week, talkDays: withDay(week.talkDays), acquired: week.acquired + acquired.length, used: week.used || used, chances: week.chances || chances }
        : week,
  };
}

/**
 * The next item: of the kind with fewer Focus Items (or, if equal, the one that
 * has had fewer turns), then first in the queue. One the Learner avoids comes
 * first, unless it has just had its turn.
 */
function pick({ focus: current, deferred: waiting, acquired, profile }: LearnerRange, { catalogue, activeGrammar = [] }: PickContext): RangeItem | null {
  const focus = new Set(current.map((f) => f.code));
  const done = new Set(acquired.map((a) => a.code));
  const deferred = new Map(waiting.map((code, i) => [code, i]));
  const turns = new Set([...done, ...waiting]);
  const place = (code: string) => deferred.get(code) ?? (isAvoided(profile, code) ? -2 : -1);
  const queue = catalogue.items
    .filter((i) => !focus.has(i.code) && !done.has(i.code) && !(i.grammarCode && activeGrammar.includes(i.grammarCode)))
    // Stable: items with the same place keep their catalogue order.
    .sort((a, b) => place(a.code) - place(b.code));
  const count = (kind: RangeKind, among: { has(code: string): boolean }) => catalogue.items.filter((i) => i.kind === kind && among.has(i.code)).length;
  const [first, second] = RANGE_KINDS;
  const lead = count(first, focus) - count(second, focus) || count(first, turns) - count(second, turns);
  const wanted = lead === 0 ? queue[0]?.kind : lead > 0 ? second : first;
  return queue.find((i) => i.kind === wanted) ?? queue[0] ?? null;
}

function withPicked(range: LearnerRange, { code }: RangeItem, at: number, now: Date): LearnerRange {
  const item: FocusItem = { code, since: now.toISOString(), introducedAt: null, lastCarriedAt: null, carriedOn: [], usedOn: [] };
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
 * Sets the pace (1 to 6). When it goes down, items already used, carried or
 * introduced stay first; the others keep their turn in the queue. The weekly
 * rule goes on from here with a new week. Free places are filled by
 * `refreshRange`. Pure.
 */
export function setRangePace(range: LearnerRange, pace: number, now: Date): LearnerRange {
  return withPace(range, pace, pace === range.pace ? range.paceChange : { on: dayOf(now), reason: "learner" });
}

function withPace(range: LearnerRange, pace: number, paceChange: PaceChange | null): LearnerRange {
  const progress = (f: FocusItem) => (f.usedOn.length > 0 ? 4 : 0) + (f.lastCarriedAt ? 2 : 0) + (f.introducedAt ? 1 : 0);
  const kept = new Set([...range.focus].sort((a, b) => progress(b) - progress(a)).slice(0, pace));
  return { ...range, pace, paceChange, focus: range.focus.filter((f) => kept.has(f)), week: null };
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

export function rangeView(range: LearnerRange, catalogue: RangeCatalogue, now: Date): RangeView {
  const known = new Map(catalogue.items.map((i) => [i.code, i]));
  const sentence = (code: string) => range.profile.items[code]?.lastSentence ?? null;
  return {
    pace: range.pace,
    paceChange: range.paceChange,
    focus: range.focus.flatMap((f) => {
      const item = known.get(f.code);
      return item ? [{ item, isNew: f.introducedAt === null, usedDays: f.usedOn.length, sentence: sentence(f.code) }] : [];
    }),
    acquired: range.acquired
      .flatMap(({ code, since }) => {
        const item = known.get(code);
        return item ? [{ code, title: item.title, since, sentence: sentence(code) }] : [];
      })
      .sort((a, b) => b.since.localeCompare(a.since)),
    conversation: conversationFocus(range),
    canTakeExtra: canTakeExtra(range),
    take: offeredTake(range.take, now),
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

/**
 * Reads a stored range; null if it is not one, so the caller never writes over
 * it. One from before the use of items was counted starts with nothing counted,
 * and one from before pace changes were noted has none.
 */
export function parseRange(value: unknown): LearnerRange | null {
  if (!isRecord(value) || value.schemaVersion !== SCHEMA_VERSION || typeof value.learnerId !== "string" || !isPace(value.pace)) return null;
  const { learnerId, pace, focus, deferred, acquired = [], week = null, paceChange = null } = value;
  const date = (v: unknown) => typeof v === "string" && !Number.isNaN(Date.parse(v));
  const dates = (v: unknown) => Array.isArray(v) && v.every(date);
  if (!Array.isArray(focus) || !focus.every(isRecord) || !Array.isArray(deferred) || !deferred.every((c) => typeof c === "string")) return null;
  const items = focus.map((f) => ({ ...f, carriedOn: f.carriedOn ?? [], usedOn: f.usedOn ?? [] }) as unknown as FocusItem);
  const isItem = (f: FocusItem) =>
    typeof f.code === "string" &&
    date(f.since) &&
    (f.introducedAt === null || date(f.introducedAt)) &&
    (f.lastCarriedAt === null || date(f.lastCarriedAt)) &&
    dates(f.carriedOn) &&
    dates(f.usedOn);
  if (!items.every(isItem)) return null;
  if (!Array.isArray(acquired) || !acquired.every((a) => isRecord(a) && typeof a.code === "string" && date(a.since))) return null;
  const isWeek = (w: unknown) =>
    isRecord(w) && date(w.from) && dates(w.talkDays) && Number.isInteger(w.acquired) && typeof w.used === "boolean" && typeof w.chances === "boolean";
  if (week !== null && !isWeek(week)) return null;
  const isChange = (c: unknown) => isRecord(c) && date(c.on) && (PACE_REASONS as readonly unknown[]).includes(c.reason);
  if (paceChange !== null && !isChange(paceChange)) return null;
  const profile = value.profile === undefined ? emptyRangeProfile() : parseRangeProfile(value.profile);
  if (!profile) return null;
  return { learnerId, schemaVersion: SCHEMA_VERSION, pace, paceChange: paceChange as PaceChange | null, focus: items, deferred, acquired: acquired as AcquiredItem[], week: week as PaceWeek | null, take: parseTake(value.take), profile };
}

function isPace(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= RANGE_PACE.min && (value as number) <= RANGE_PACE.max;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
