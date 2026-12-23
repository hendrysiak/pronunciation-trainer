// Finding words, sentences and parts to read aloud in the text of a book.
// Offsets are positions in a paragraph, so the reader can mark what it finds.
import { wordsOf } from "./content/lexicon";

/** A stretch of a paragraph. */
export interface Span {
  text: string;
  start: number;
  end: number;
}

/** Letters with inner apostrophes or hyphens, as printed: `don’t`, `drawing-room`, `Brontë`. */
const WORD = /\p{L}+(?:['’-]\p{L}+)*/gu;

/** The word a position falls in or right after; null between words. */
export function wordAtOffset(paragraph: string, offset: number): Span | null {
  for (const m of paragraph.matchAll(WORD)) {
    const end = m.index + m[0].length;
    if (m.index > offset) return null;
    if (offset <= end) return { text: m[0], start: m.index, end };
  }
  return null;
}

/** A full stop after these does not end a sentence; nor does one after a single initial. */
const ABBREVIATIONS = new Set(["mr", "mrs", "ms", "messrs", "dr", "st", "prof", "rev", "hon", "capt", "col", "gen", "lieut", "lt", "sgt", "esq", "vs", "viz", "vol", "no"]);

/** The sentences of a paragraph, closing quotes included. */
export function sentenceSpans(paragraph: string): Span[] {
  const spans: Span[] = [];
  let start = 0;
  const add = (end: number) => {
    const text = paragraph.slice(start, end);
    const lead = text.length - text.trimStart().length;
    if (wordsOf(text).length > 0) spans.push({ text: text.trim(), start: start + lead, end: start + text.trimEnd().length });
  };
  for (const m of paragraph.matchAll(/[.?!…]+[”’"')\]]*\s+(?=[“‘"'(\[]*[\p{Lu}\p{N}])/gu)) {
    const before = /(\p{L}+)$/u.exec(paragraph.slice(0, m.index))?.[1] ?? "";
    if (m[0].startsWith(".") && !m[0].startsWith("..") && (ABBREVIATIONS.has(before.toLowerCase()) || (/^\p{Lu}$/u.test(before) && before !== "I"))) continue;
    add(m.index + m[0].length);
    start = m.index + m[0].length;
  }
  add(paragraph.length);
  return spans;
}

/** The sentence a position falls in; null where a paragraph has none. */
export function sentenceAt(paragraph: string, offset: number): Span | null {
  return sentenceSpans(paragraph).find((s) => offset < s.end) ?? null;
}

/** Longest context sent with a word, in characters. */
export const MAX_CONTEXT = 400;

/** The sentence around a word; of a longer one, the part around the word. */
export function contextOf(paragraph: string, word: Pick<Span, "start" | "end">, max: number = MAX_CONTEXT): string {
  const sentence = sentenceSpans(paragraph).find((s) => word.start < s.end) ?? { start: 0, end: paragraph.length };
  if (sentence.end - sentence.start <= max) return paragraph.slice(sentence.start, sentence.end);
  const room = max - 4;
  const from = Math.max(sentence.start, Math.min(word.start - Math.floor(room / 2), sentence.end - room));
  const to = Math.min(sentence.end, from + room);
  // Whole words only, but never cutting off the word itself.
  const cutStart = from === sentence.start ? from : Math.min(word.start, paragraph.indexOf(" ", from) + 1);
  const cutEnd = to === sentence.end ? to : Math.max(word.end, paragraph.lastIndexOf(" ", to));
  return `${from === sentence.start ? "" : "… "}${paragraph.slice(cutStart, cutEnd)}${to === sentence.end ? "" : " …"}`;
}

/** The text before and after a stretch of a paragraph, the paragraphs next to it included; cut at spaces. */
export function textAround(paragraphs: readonly string[], index: number, { start, end }: Pick<Span, "start" | "end">, before = 900, after = 300): string {
  const paragraph = paragraphs[index]!;
  let from = "";
  for (let i = index; i >= 0 && from.length <= before; i--) from = i === index ? paragraph.slice(0, start) : `${paragraphs[i]!} ${from}`;
  let to = "";
  for (let i = index; i < paragraphs.length && to.length <= after; i++) to = i === index ? paragraph.slice(end) : `${to} ${paragraphs[i]!}`;
  if (from.length > before) from = from.slice(-before).replace(/^\S*\s+/, "");
  if (to.length > after) to = to.slice(0, after).replace(/\s+\S*$/, "");
  return `${from}${paragraph.slice(start, end)}${to}`;
}

/** Longest part read in one recording: about 15 seconds. Azure ends a recording by itself at the first long pause. */
export const READING_PART_CHARACTERS = 220;

/** A paragraph as parts to read aloud one by one: whole sentences where they fit, long ones cut at a comma or a space. */
export function readingParts(paragraph: string, max: number = READING_PART_CHARACTERS): string[] {
  const parts: string[] = [];
  let current = "";
  for (const { text } of sentenceSpans(paragraph).flatMap((s) => cutLong(s.text, max))) {
    if (current && current.length + 1 + text.length > max) {
      parts.push(current);
      current = "";
    }
    current = current ? `${current} ${text}` : text;
  }
  if (current) parts.push(current);
  return parts;
}

function cutLong(sentence: string, max: number): { text: string }[] {
  const out: { text: string }[] = [];
  let rest = sentence;
  while (rest.length > max) {
    const window = rest.slice(0, max);
    const clause = Math.max(-1, ...[...window.matchAll(/[,;:—–]["”’]?\s*/g)].map((m) => m.index + m[0].length));
    const space = window.lastIndexOf(" ") + 1;
    // A cut in the first third leaves too little to say.
    const at = clause > max / 3 ? clause : space > 0 ? space : max;
    out.push({ text: rest.slice(0, at).trim() });
    rest = rest.slice(at).trim();
  }
  if (wordsOf(rest).length > 0) out.push({ text: rest });
  return out;
}

/** What Azure gets to compare a reading with: plain quotes, and no dashes that glue two words together. */
export function spokenText(text: string): string {
  return text
    .replace(/[’‘]/g, "'")
    .replace(/[“”«»_*]/g, "")
    .replace(/\s*(?:—|–|--)+\s*/g, ", ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Longest sentence to shadow: more is hard to hold in memory. */
export const MAX_SHADOW_WORDS = 22;
const MIN_SHADOW_WORDS = 4;

/** The sentences of a paragraph worth repeating after the narrator, with their place in it. */
export function shadowSentences(paragraph: string): Span[] {
  return sentenceSpans(paragraph).filter(({ text }) => {
    const words = wordsOf(text).length;
    return words >= MIN_SHADOW_WORDS && words <= MAX_SHADOW_WORDS;
  });
}

/** A paragraph read aloud in a session: long enough to be worth it, short enough for its few minutes. */
const PRACTICE_WORDS = { min: 25, max: 110 } as const;

/**
 * The paragraph for a session's reading step: the first one from `from` on (then
 * from the start of the chapter) that fits the exercise. Null when none does.
 */
export function practiceParagraph(paragraphs: readonly string[], from: number, exercise: "aloud" | "shadow"): number | null {
  const fits = (p: string) => {
    const words = wordsOf(p).length;
    return exercise === "aloud" ? words >= PRACTICE_WORDS.min && words <= PRACTICE_WORDS.max : shadowSentences(p).length >= 2;
  };
  const order = paragraphs.map((_, i) => (from + i) % paragraphs.length);
  return order.find((i) => fits(paragraphs[i]!)) ?? null;
}
