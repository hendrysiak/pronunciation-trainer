// A human narrator for a book: LibriVox recordings matched to the ebook's text.
// A speech recogniser hears each recording (scripts/narrator); here its words
// are found in the book, so the reader can highlight what is being read.
// No runtime imports: Node runs this file directly in scripts/narrator.
import type { Book } from "./reading";

/** One MP3 of a LibriVox recording. */
export interface NarratorSection {
  /** As LibriVox numbers it. */
  number: number;
  title: string;
  /** On archive.org; the app plays it from there. */
  url: string;
  seconds: number;
}

/** A LibriVox recording of a book, as found in its catalogue. */
export interface Recording {
  /** LibriVox project id. */
  id: number;
  title: string;
  seconds: number;
  sections: number;
}

/**
 * `books/<id>/narrator/request.json`: which recording to match, and which of
 * its sections. Writing it starts the matching in the data repo.
 */
export interface NarratorRequest {
  recording: number;
  title: string;
  readers: string[];
  sections: NarratorSection[];
  /** Numbers of the sections to match. */
  wanted: number[];
  /** ISO 8601. */
  requestedAt: string;
}

/** `books/<id>/narrator/status.json`: what the matching has done so far. */
export interface NarratorStatus {
  recording: number;
  /** By section number: the chapters found in it, or why there are none. */
  sections: Record<string, { chapters: number[]; error?: string }>;
  /** `requestedAt` of the request it went through to the end. */
  finished?: string;
}

/** One spoken word of a chapter: `[paragraph, offset, length, start ms, end ms]`. Short, because a chapter has thousands. */
export type NarratedWord = [paragraph: number, offset: number, length: number, start: number, end: number];

/** The part of a chapter one section reads. */
export interface NarratedPart {
  section: number;
  url: string;
  words: NarratedWord[];
}

/** `books/<id>/narrator/chapter-<n>.json` */
export interface NarratedChapter {
  recording: number;
  /** In the order of the text. */
  parts: NarratedPart[];
}

/** Body of `GET /reading/books/:id/narrator`. */
export interface NarratorResponse {
  request: NarratorRequest | null;
  status: NarratorStatus | null;
}

/** Sections matched at once: about an hour or two of audio. */
export const SECTIONS_PER_REQUEST = 4;

// ---- Which sections to match ----

/**
 * The sections likely to read a chapter and what follows. Nobody has listened
 * yet, so this goes by length: a chapter that starts a third of the way through
 * the text is read about a third of the way through the audio. One section
 * earlier is taken too, because it is only a guess.
 */
export function sectionsFor(book: Pick<Book, "chapters">, chapter: number, sections: readonly NarratorSection[], count: number = SECTIONS_PER_REQUEST): number[] {
  const length = (chapters: Book["chapters"]) => chapters.reduce((n, c) => n + c.paragraphs.reduce((m, p) => m + p.length, 0), 0);
  const share = length(book.chapters.slice(0, chapter)) / Math.max(1, length(book.chapters));
  const total = sections.reduce((n, s) => n + s.seconds, 0);
  let passed = 0;
  let index = 0;
  while (index < sections.length - 1 && passed + sections[index]!.seconds <= share * total) passed += sections[index++]!.seconds;
  const first = Math.max(0, index - 1);
  return sections.slice(first, first + count).map((s) => s.number);
}

// ---- Matching ----

/** A word the recogniser heard; times in seconds, absent when it could not place the word. */
export interface HeardWord {
  word: string;
  start?: number;
  end?: number;
}

interface Token {
  text: string;
  chapter: number;
  paragraph: number;
  offset: number;
  length: number;
}

const plain = (word: string) => word.normalize("NFD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** Every word of the book with its place. A hyphen joins two words: narrators say them apart. */
function tokensOf(book: Pick<Book, "chapters">): Token[] {
  return book.chapters.flatMap((c, chapter) =>
    c.paragraphs.flatMap((p, paragraph) =>
      [...p.matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu)].map((m) => ({ text: plain(m[0]), chapter, paragraph, offset: m.index, length: m[0].length })),
    ),
  );
}

/** Words in a row that must agree for a sure match. */
const ANCHOR = 5;
/** Longest gap between sure matches that is compared word by word. */
const MAX_GAP = 400;
/** A chapter counts as read when at least this many of its words were matched in a section. */
const MIN_CHAPTER_WORDS = 20;
/** Of the words between the first and the last match, the share that must match: less is another book, or an abridged one. */
const MIN_MATCHED = 0.5;

/**
 * Finds what a section reads in the book and gives every word of that stretch
 * its time. Introductions, disclaimers and the narrator's closing words are not
 * in the book, so they match nothing and drop out. Words that were misheard get
 * a time between their neighbours. Empty when the section is not from this book.
 */
export function matchNarration(book: Pick<Book, "chapters">, heardWords: readonly HeardWord[]): { chapter: number; words: NarratedWord[] }[] {
  const tokens = tokensOf(book);
  const heard = heardWords.flatMap(({ word, start, end }) => word.split(/[\s—–-]+/).flatMap((w) => (plain(w) ? [{ text: plain(w), start, end }] : [])));
  const pairs = matchTokens(tokens.map((t) => t.text), heard.map((h) => h.text));
  if (pairs.length === 0) return [];
  const first = pairs[0]![0];
  const last = pairs.at(-1)![0];
  if (pairs.length / (last - first + 1) < MIN_MATCHED) return [];

  const times: ({ start: number; end: number } | null)[] = new Array(last - first + 1).fill(null);
  let latest = 0;
  for (const [t, h] of pairs) {
    const { start, end } = heard[h]!;
    if (start === undefined || end === undefined || start < latest) continue;
    latest = start;
    times[t - first] = { start, end };
  }
  fillGaps(times);

  const chapters = new Map<number, { words: NarratedWord[]; matched: number }>();
  const matched = new Set(pairs.map(([t]) => t));
  for (let i = first; i <= last; i++) {
    const time = times[i - first];
    if (!time) continue;
    const { chapter, paragraph, offset, length } = tokens[i]!;
    const entry = chapters.get(chapter) ?? { words: [], matched: 0 };
    entry.words.push([paragraph, offset, length, Math.round(time.start * 1000), Math.round(time.end * 1000)]);
    if (matched.has(i)) entry.matched++;
    chapters.set(chapter, entry);
  }
  return [...chapters].flatMap(([chapter, { words, matched: n }]) =>
    // A stray match at the edge of the next chapter is not a reading of it; a very short chapter is.
    n >= Math.min(MIN_CHAPTER_WORDS, tokens.filter((t) => t.chapter === chapter).length * MIN_MATCHED) ? [{ chapter, words }] : [],
  );
}

/** Pairs of positions with the same word, both rising. */
function matchTokens(text: readonly string[], heard: readonly string[]): [number, number][] {
  // Runs of words that occur once in the book and once in the recording.
  const runs = (list: readonly string[]) => {
    const seen = new Map<string, number>();
    for (let i = 0; i + ANCHOR <= list.length; i++) {
      const key = list.slice(i, i + ANCHOR).join(" ");
      seen.set(key, seen.has(key) ? -1 : i);
    }
    return seen;
  };
  const inText = runs(text);
  const anchors: [number, number][] = [];
  for (const [key, h] of runs(heard)) {
    const t = inText.get(key);
    if (h >= 0 && t !== undefined && t >= 0) anchors.push([t, h]);
  }
  anchors.sort((a, b) => a[1] - b[1]);
  const sure = nearby(rising(anchors));
  if (sure.length === 0) return [];

  const pairs = new Map<number, number>();
  for (const [t, h] of sure) for (let k = 0; k < ANCHOR; k++) if (!pairs.has(t + k)) pairs.set(t + k, h + k);
  const fixed = rising([...pairs].sort((a, b) => a[1] - b[1] || a[0] - b[0]));

  // The gaps between sure matches, and a little before the first and after the last.
  const out: [number, number][] = [];
  const [t0, h0] = fixed[0]!;
  const lead = Math.min(ANCHOR * 4, t0, h0);
  out.push(...common(text, heard, t0 - lead, t0, h0 - lead, h0));
  fixed.forEach(([t, h], i) => {
    out.push([t, h]);
    const [nextT, nextH] = fixed[i + 1] ?? [Math.min(text.length, t + 1 + ANCHOR * 4), Math.min(heard.length, h + 1 + ANCHOR * 4)];
    if (nextT - t > 1 && nextH - h > 1 && nextT - t <= MAX_GAP && nextH - h <= MAX_GAP) out.push(...common(text, heard, t + 1, nextT, h + 1, nextH));
  });
  return out;
}

/** The longest run of pairs that rise in both lists; `pairs` is sorted by the second. */
function rising(pairs: readonly [number, number][]): [number, number][] {
  const tails: number[] = [];
  const before: number[] = new Array(pairs.length).fill(-1);
  pairs.forEach(([t], i) => {
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (pairs[tails[mid]!]![0] < t) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0) before[i] = tails[lo - 1]!;
    tails[lo] = i;
  });
  const out: [number, number][] = [];
  for (let i = tails.at(-1) ?? -1; i >= 0; i = before[i]!) out.push(pairs[i]!);
  return out.reverse();
}

/** The largest group of anchors with no jump in the book far longer than the one in the recording: a phrase quoted elsewhere is left out. */
function nearby(anchors: readonly [number, number][]): [number, number][] {
  const groups: [number, number][][] = [];
  for (const anchor of anchors) {
    const last = groups.at(-1)?.at(-1);
    if (last && anchor[0] - last[0] <= 3 * (anchor[1] - last[1]) + MAX_GAP) groups.at(-1)!.push(anchor);
    else groups.push([anchor]);
  }
  return groups.reduce((a, b) => (b.length > a.length ? b : a), []);
}

/** The longest common subsequence of two short stretches. */
function common(a: readonly string[], b: readonly string[], a0: number, a1: number, b0: number, b1: number): [number, number][] {
  const n = a1 - a0;
  const m = b1 - b0;
  if (n <= 0 || m <= 0) return [];
  const width = m + 1;
  const best = new Uint16Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      best[i * width + j] = a[a0 + i] === b[b0 + j] ? best[(i + 1) * width + j + 1]! + 1 : Math.max(best[(i + 1) * width + j]!, best[i * width + j + 1]!);
    }
  }
  const out: [number, number][] = [];
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (a[a0 + i] === b[b0 + j]) out.push([a0 + i++, b0 + j++]);
    else if (best[(i + 1) * width + j]! >= best[i * width + j + 1]!) i++;
    else j++;
  }
  return out;
}

/** Words without a time share the time between their neighbours evenly. */
function fillGaps(times: ({ start: number; end: number } | null)[]): void {
  let last = -1;
  for (let i = 0; i < times.length; i++) {
    const now = times[i];
    if (!now) continue;
    if (last >= 0 && i - last > 1) {
      const from = times[last]!.end;
      const step = Math.max(0, now.start - from) / (i - last - 1);
      for (let k = last + 1; k < i; k++) times[k] = { start: from + step * (k - last - 1), end: from + step * (k - last) };
    }
    last = i;
  }
}

/** The chapter with a section's words put in; a section matched again replaces itself, another recording's parts go. Pure. */
export function withPart(chapter: NarratedChapter | null, recording: number, part: NarratedPart): NarratedChapter {
  const others = chapter?.recording === recording ? chapter.parts.filter((p) => p.section !== part.section) : [];
  const start = ({ words }: NarratedPart) => (words[0] ? words[0][0] * 1e6 + words[0][1] : 0);
  return { recording, parts: [...others, part].sort((a, b) => start(a) - start(b)) };
}

// ---- Playing ----

/** The word being said at `ms`: the last one that has started; null before the first. */
export function narratedWordAt(words: readonly NarratedWord[], ms: number): NarratedWord | null {
  let lo = 0;
  let hi = words.length - 1;
  let found: NarratedWord | null = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (words[mid]![3] <= ms) {
      found = words[mid]!;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}

/** Where to start playing from a place in the text: the part and the time in ms. Null when the narrator reads nothing from there on. */
export function narratedStart(chapter: NarratedChapter, paragraph: number, offset = 0): { part: number; ms: number } | null {
  for (const [part, { words }] of chapter.parts.entries()) {
    const word = words.find((w) => w[0] > paragraph || (w[0] === paragraph && w[1] + w[2] > offset));
    if (word) return { part, ms: word[3] };
  }
  return null;
}

/** When a stretch of a paragraph is read; null when the narrator does not read it. */
export function narratedSpan(chapter: NarratedChapter, paragraph: number, start: number, end: number): { url: string; from: number; to: number } | null {
  for (const { url, words } of chapter.parts) {
    const said = words.filter((w) => w[0] === paragraph && w[1] >= start && w[1] < end);
    if (said.length > 0) return { url, from: said[0]![3], to: said.at(-1)![4] };
  }
  return null;
}

// ---- Requests ----

/** Reads `POST /reading/books/:id/narrator`: `{ recording, wanted }`. Null when it is not one. */
export function parseNarratorChoice(body: unknown): { recording: number; wanted: number[] } | null {
  if (typeof body !== "object" || body === null) return null;
  const { recording, wanted } = body as Record<string, unknown>;
  const isNumber = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;
  if (!isNumber(recording) || !Array.isArray(wanted) || wanted.length === 0 || wanted.length > 20 || !wanted.every(isNumber)) return null;
  return { recording, wanted };
}
