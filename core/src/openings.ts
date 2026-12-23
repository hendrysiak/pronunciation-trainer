// Conversation Openings: what was practised lately and the partner makes room
// for in a conversation, a few at a time: Focus Items, a Grammar Target and
// Phrase Set items.
import type { GrammarCatalogue, GrammarItem } from "./content/grammar";
import type { PhraseSetItem, PhraseSets } from "./content/phrase-sets";
import type { RangeCatalogue, RangeItem } from "./content/range";
import type { GrammarResponse } from "./grammar";
import { dayOf, InvalidSubmission } from "./records";
import type { ListedPhrase } from "./phrase-reviews";

/** More would crowd out natural talk. */
export const MAX_OPENINGS = 4;
/** At most this many of them are Focus Items. */
export const MAX_CONVERSATION_FOCUS = 3;

export const OPENING_KINDS = ["focus", "grammar", "phrase"] as const;

/** One opening, as the app shows it and sends its code. */
export interface Opening {
  kind: (typeof OPENING_KINDS)[number];
  code: string;
  title: string;
}

/** The openings of a conversation, with their content. */
export interface Openings {
  focusItems: RangeItem[];
  grammar: GrammarItem | null;
  phrases: PhraseSetItem[];
}

/** The content the codes refer to. */
export interface OpeningContent {
  range: RangeCatalogue;
  grammar: GrammarCatalogue;
  phraseSets: PhraseSets;
}

/** The Grammar Target whose turn it is: the one 'Start' would practise, else the first active one; null when none is active. */
export function grammarOpening({ targets, start }: Pick<GrammarResponse, "targets" | "start">): string | null {
  return start?.kind === "practice" ? start.code : (targets.find((t) => !t.waiting)?.code ?? null);
}

/** Phrases to look for in a conversation: those reviewed at least once, the soonest due first. */
export function reviewedPhrases(listed: readonly ListedPhrase[]): ListedPhrase[] {
  return listed.filter((p) => p.card !== null).sort((a, b) => a.card!.due.localeCompare(b.card!.due));
}

/**
 * What a conversation makes room for: up to 3 Focus Items, then the Grammar
 * Target, then reviewed Phrase Set items, the soonest due first, 4 in all. When
 * the Focus Items leave a single place, a phrase that is due now takes it before
 * the Grammar Target, or phrases would never have a turn at a higher pace.
 */
export function chooseOpenings(practised: {
  /** Those whose turn it is, first the least recently carried. */
  focusItems: readonly Pick<Opening, "code" | "title">[];
  grammar: Pick<Opening, "code" | "title"> | null;
  phrases: readonly ListedPhrase[];
  now: Date;
}): Opening[] {
  const focus = practised.focusItems.slice(0, MAX_CONVERSATION_FOCUS).map(({ code, title }): Opening => ({ kind: "focus", code, title }));
  const places = MAX_OPENINGS - focus.length;
  const reviewed = reviewedPhrases(practised.phrases);
  const phrases = reviewed.map(({ item }): Opening => ({ kind: "phrase", code: item.code, title: item.phrase }));
  const grammar = practised.grammar ? [{ kind: "grammar", code: practised.grammar.code, title: practised.grammar.title } satisfies Opening] : [];
  const isDue = reviewed[0] !== undefined && reviewed[0].card!.due <= dayOf(practised.now);
  const rest = places === 1 && isDue ? phrases : [...grammar, ...phrases];
  return [...focus, ...rest.slice(0, places)];
}

/** The codes of openings, as requests carry them: `focusItems` and `phrases` are lists, `grammar` is one code. Kinds without any are left out. */
export function openingCodes(openings: readonly Opening[]): { focusItems?: string[]; phrases?: string[]; grammar?: string } {
  const codes = (kind: Opening["kind"]) => openings.filter((o) => o.kind === kind).map((o) => o.code);
  const [focusItems, phrases, [grammar]] = [codes("focus"), codes("phrase"), codes("grammar")];
  return { ...(focusItems.length > 0 ? { focusItems } : {}), ...(phrases.length > 0 ? { phrases } : {}), ...(grammar === undefined ? {} : { grammar }) };
}

/** Reads `openingCodes` from a request; what is left out is empty. Throws InvalidSubmission. */
export function parseOpenings(o: { focusItems?: unknown; phrases?: unknown; grammar?: unknown }, content: OpeningContent): Openings {
  const focusItems = parseFocusCodes(o.focusItems, content.range);
  const phrases = o.phrases === undefined ? [] : codeList(o.phrases, "phrases", MAX_OPENINGS, content.phraseSets.sets.flatMap((s) => s.items), "the Phrase Sets");
  const grammar = o.grammar === undefined || o.grammar === null ? null : content.grammar.items.find((i) => i.code === o.grammar);
  if (grammar === undefined) throw new InvalidSubmission("grammar", "is not in the Grammar Catalogue");
  if (focusItems.length + phrases.length + (grammar ? 1 : 0) > MAX_OPENINGS) throw new InvalidSubmission("body", `has more than ${MAX_OPENINGS} openings`);
  return { focusItems, grammar, phrases };
}

/** The Focus Items a conversation carries, sent as at most 3 different codes; none when left out. Throws InvalidSubmission. */
export function parseFocusCodes(value: unknown, range: RangeCatalogue): RangeItem[] {
  return value === undefined ? [] : codeList(value, "focusItems", MAX_CONVERSATION_FOCUS, range.items, "the Range Catalogue");
}

function codeList<T extends { code: string }>(value: unknown, path: string, max: number, items: readonly T[], where: string): T[] {
  if (!Array.isArray(value) || value.length > max || new Set(value).size !== value.length) {
    throw new InvalidSubmission(path, `must be a list of at most ${max} different codes`);
  }
  return value.map((code: unknown, i) => {
    const item = items.find((candidate) => candidate.code === code);
    if (!item) throw new InvalidSubmission(`${path}[${i}]`, `is not in ${where}`);
    return item;
  });
}

/** Openings by title, to show again later. */
export function openingList({ focusItems, grammar, phrases }: Openings): Opening[] {
  return [
    ...focusItems.map(({ code, title }): Opening => ({ kind: "focus", code, title })),
    ...(grammar ? [{ kind: "grammar", code: grammar.code, title: grammar.title } satisfies Opening] : []),
    ...phrases.map(({ code, phrase }): Opening => ({ kind: "phrase", code, title: phrase })),
  ];
}
