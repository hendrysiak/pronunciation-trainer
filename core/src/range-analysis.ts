// After a conversation Claude marks where Range Catalogue items fitted, were
// used or were tried with a wrong form, and suggests richer versions of the
// Learner's own sentences. Here is what it is asked about, and the check of
// its answer: whatever does not quote the Learner's words is dropped.
import { containsForm, type RangeCatalogue, type RangeItem } from "./content/range";
import { parseFocusCodes, type Turn } from "./conversation";
import type { LearnerRange } from "./focus";
import { InvalidSubmission } from "./records";
import type { RangeCounts, RangeRecord, RangeSuggestion, RangeTry } from "./range-profile";
import { learnerWords, parseLines, parseRecordId, plainWords, readFields } from "./transcript";

export const MAX_SUGGESTIONS = 3;
/** Far above one line in Polish; a longer note is not what was asked for. */
const MAX_NOTE_LENGTH = 300;

/** `POST /range/analyse`, read: a finished conversation. */
export interface RangeTextRequest {
  /** Chosen by the app, so a conversation sent again is analysed and counted once. */
  id: string;
  /** When the conversation ended: it can be sent much later, e.g. after being offline. */
  at: string;
  lines: Turn[];
  /** Codes of the Focus Items it carried. */
  focusItems: string[];
}

/** Reads the body of `POST /range/analyse`. A time in the future (a wrong clock) becomes `now`. Throws InvalidSubmission. */
export function parseRangeText(body: unknown, catalogue: RangeCatalogue, now: Date): RangeTextRequest {
  const o = readFields(body, "body", ["id", "at", "lines", "focusItems"]);
  const at = typeof o.at === "string" ? Date.parse(o.at) : NaN;
  if (Number.isNaN(at)) throw new InvalidSubmission("at", "is not a time");
  return {
    id: parseRecordId(o.id),
    at: new Date(Math.min(at, now.getTime())).toISOString(),
    lines: parseLines(o.lines),
    focusItems: parseFocusCodes(o.focusItems, catalogue).map((i) => i.code),
  };
}

/** The items Claude looks for in a conversation. */
export interface RangeQuestion {
  /** Focus Items, also those the conversation carried that have left the focus since: suggestions are for these. */
  focus: RangeItem[];
  /** Acquired Items: are they still used? */
  acquired: RangeItem[];
  /** Structures still queued: chances and uses only, to pick the next ones. */
  watched: RangeItem[];
}

export function rangeQuestion(range: LearnerRange, carried: readonly string[], catalogue: RangeCatalogue): RangeQuestion {
  const focus = new Set([...range.focus.map((f) => f.code), ...carried]);
  const acquired = new Set(range.acquired.map((a) => a.code).filter((c) => !focus.has(c)));
  return {
    focus: catalogue.items.filter((i) => focus.has(i.code)),
    acquired: catalogue.items.filter((i) => acquired.has(i.code)),
    watched: catalogue.items.filter((i) => i.kind === "structure" && !focus.has(i.code) && !acquired.has(i.code)),
  };
}

/** The JSON schema of the analysis. */
export function rangeAnalysisSchema(): Record<string, unknown> {
  const object = (properties: Record<string, unknown>) => ({ type: "object", additionalProperties: false, required: Object.keys(properties), properties });
  const list = (items: unknown) => ({ type: "array", items });
  const text = { type: "string" };
  // Plain text, not a list of allowed codes: an unknown one is dropped when the answer is read.
  return object({
    items: list(object({ code: text, uses: list(text), tries: list(object({ sentence: text, corrected: text })), chances: list(text) })),
    suggestions: list(object({ code: text, sentence: text, richer: text, note: text })),
  });
}

/**
 * Claude's analysis, checked; null if it does not follow the schema. Dropped are
 * unknown items, quotes the Learner never said, a use of a phrase in none of its
 * forms, and a try or suggestion that changes nothing or still lacks the phrase.
 * One place counts for an item once: as a try before a use, as a use before a chance.
 */
export function readRangeAnalysis(value: unknown, lines: readonly Turn[], question: RangeQuestion): Pick<RangeRecord, "items" | "suggestions"> | null {
  if (!isRecord(value) || !Array.isArray(value.items) || !Array.isArray(value.suggestions)) return null;
  const said = learnerWords(lines);
  const focus = new Map(question.focus.map((i) => [i.code, i]));
  const practised = new Map([...question.focus, ...question.acquired].map((i) => [i.code, i]));
  const known = new Map([...practised, ...question.watched.map((i) => [i.code, i] as const)]);

  /** Where each item was already found. */
  const taken = new Map<string, { from: number; to: number }[]>();
  const take = (code: string, quote: string): boolean => {
    const wanted = plainWords(quote);
    if (wanted.trim() === "") return false;
    const places = taken.get(code) ?? [];
    for (let at = said.indexOf(wanted); at >= 0; at = said.indexOf(wanted, at + 1)) {
      // Without the spaces around it: the one that ends a place can start the next.
      const place = { from: at + 1, to: at + wanted.length - 1 };
      if (places.some((p) => place.from < p.to && p.from < place.to)) continue;
      taken.set(code, [...places, place]);
      return true;
    }
    return false;
  };
  const hasItem = ({ forms }: RangeItem, sentence: string) => !forms || forms.some((f) => containsForm(sentence, f.text));
  const isBetter = (item: RangeItem, sentence: string, better: string) =>
    plainWords(better).trim() !== "" && plainWords(better) !== plainWords(sentence) && better.length <= 2 * sentence.length + 150 && hasItem(item, better);

  const marks: { item: RangeItem; uses: string[]; tries: RangeTry[]; chances: string[] }[] = [];
  for (const entry of value.items as unknown[]) {
    if (!isRecord(entry) || typeof entry.code !== "string" || !isTexts(entry.uses) || !isTexts(entry.chances) || !Array.isArray(entry.tries)) return null;
    if (!entry.tries.every((t) => isRecord(t) && typeof t.sentence === "string" && typeof t.corrected === "string")) return null;
    const item = known.get(entry.code);
    if (item) marks.push({ item, uses: entry.uses, tries: entry.tries as RangeTry[], chances: entry.chances });
  }

  const items: RangeCounts = {};
  const into = (code: string) => (items[code] ??= { chances: 0, uses: [], tries: [] });
  for (const { item, tries } of marks) {
    if (!practised.has(item.code)) continue;
    for (const { sentence, corrected } of tries) {
      if (isBetter(item, sentence, corrected) && take(item.code, sentence)) into(item.code).tries.push({ sentence: sentence.trim(), corrected: corrected.trim() });
    }
  }
  for (const { item, uses } of marks) {
    for (const sentence of uses) {
      if (!hasItem(item, sentence) || !take(item.code, sentence)) continue;
      into(item.code).uses.push(sentence.trim());
      into(item.code).chances++;
    }
  }
  for (const { item, chances } of marks) {
    for (const quote of chances) if (take(item.code, quote)) into(item.code).chances++;
  }

  const suggestions: RangeSuggestion[] = [];
  for (const s of value.suggestions as unknown[]) {
    if (!isRecord(s)) return null;
    const { code, sentence, richer, note } = s;
    if (typeof code !== "string" || typeof sentence !== "string" || typeof richer !== "string" || typeof note !== "string") return null;
    const item = focus.get(code);
    const quoted = plainWords(sentence);
    const usable =
      item !== undefined &&
      quoted.trim() !== "" &&
      said.includes(quoted) &&
      isBetter(item, sentence, richer) &&
      // The Learner used it there, or tried to: that is shown on its own.
      !(item.forms && hasItem(item, sentence)) &&
      ![...(items[code]?.uses ?? []), ...(items[code]?.tries ?? []).map((t) => t.sentence)].some((u) => plainWords(u) === quoted) &&
      note.trim() !== "" &&
      note.length <= MAX_NOTE_LENGTH &&
      !suggestions.some((other) => plainWords(other.sentence) === quoted);
    if (!usable || suggestions.length === MAX_SUGGESTIONS) continue;
    suggestions.push({ code, sentence: sentence.trim(), richer: richer.trim(), note: note.trim() });
    // Where a suggestion fits there was a chance, also when it is not marked as one.
    if (take(code, sentence)) into(code).chances++;
  }
  return { items, suggestions };
}

/** What the Learner sees after a conversation; everything empty when nothing would have fitted. */
export interface RangeFeedback {
  /** Correct uses of Focus Items and Acquired Items, one sentence each. */
  uses: { title: string; sentence: string }[];
  tries: ({ title: string } & RangeTry)[];
  suggestions: ({ title: string } & Omit<RangeSuggestion, "code">)[];
}

/** Body of `POST /range/analyse`. */
export interface RangeAnalysisResponse {
  feedback: RangeFeedback;
}

export function rangeFeedback({ items, practised, suggestions }: RangeRecord, catalogue: RangeCatalogue): RangeFeedback {
  const title = (code: string) => catalogue.items.find((i) => i.code === code)?.title ?? code;
  const shown = practised.flatMap((code) => (items[code] ? [{ title: title(code), ...items[code] }] : []));
  return {
    uses: shown.flatMap(({ title, uses }) => uses.slice(0, 1).map((sentence) => ({ title, sentence }))),
    tries: shown.flatMap(({ title, tries }) => tries.map((t) => ({ title, ...t }))),
    suggestions: suggestions.map(({ code, ...s }) => ({ title: title(code), ...s })),
  };
}

const isTexts = (value: unknown): value is string[] => Array.isArray(value) && value.every((v) => typeof v === "string");

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
