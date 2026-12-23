// Reading Room: books as data, read from EPUB files, split into segments that
// are read aloud by a General American TTS voice with word timestamps.
import { wordsOf } from "./content/lexicon";
import { sentencesOf } from "./content/passage";
import { InvalidSubmission } from "./records";
import { readFields } from "./transcript";

export const BOOK_SOURCES = ["gutenberg", "standard-ebooks", "epub"] as const;
export type BookSource = (typeof BOOK_SOURCES)[number];

export const DIFFICULTIES = ["easier", "standard", "harder"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export interface Chapter {
  title: string;
  paragraphs: string[];
}

export interface Book {
  /** Stable, path-safe: `gutenberg-1342`, `epub-<hash>`. */
  id: string;
  title: string;
  author: string;
  source: BookSource;
  /** A rough tag from sentence and word length; see `difficultyOf`. */
  difficulty: Difficulty;
  chapters: Chapter[];
}

/** What the library lists, without the text. */
export interface BookSummary {
  id: string;
  title: string;
  author: string;
  source: BookSource;
  difficulty: Difficulty;
  chapters: number;
  words: number;
}

/** Azure TTS on F0: 0.5 million characters a month free (Azure pricing page, checked 2026-12-18). */
export const AZURE_F0_TTS_MONTHLY_CHARACTERS = 500_000;

/** Characters per audio segment: about a minute and a half of speech, far below Azure's 10 minutes per request. */
export const SEGMENT_CHARACTERS = 1500;

/** Largest book the Worker stores (UTF-8 bytes of its JSON). */
export const MAX_BOOK_BYTES = 4 * 1024 * 1024;

// ---- Difficulty ----

/**
 * A rough difficulty tag from the Flesch–Kincaid grade of a text sample:
 * below grade 7 easier, above grade 11 harder. Old novels with long sentences
 * land in "harder", which is the point of the tag.
 */
export function difficultyOf(text: string): Difficulty {
  const grade = fleschKincaidGrade(text);
  if (grade < 7) return "easier";
  if (grade > 11) return "harder";
  return "standard";
}

export function fleschKincaidGrade(text: string): number {
  const sentences = sentencesOf(text).length || 1;
  const words = wordsOf(text);
  if (words.length === 0) return 0;
  const syllables = words.reduce((n, w) => n + syllableGuess(w), 0);
  return 0.39 * (words.length / sentences) + 11.8 * (syllables / words.length) - 15.59;
}

/** Vowel groups, less a silent final e; at least one. Good enough for a rough tag. */
function syllableGuess(word: string): number {
  const groups = word.replace(/e$/, "").match(/[aeiouy]+/g)?.length ?? 0;
  return Math.max(1, groups);
}

// ---- Copyright ----

/**
 * Whether a text is free in the EU: the author died more than 70 years ago
 * (protection runs to the end of the 70th year). Unknown death years are not.
 */
export function euPublicDomain(deathYear: number | null, now: Date): boolean {
  return deathYear !== null && deathYear + 70 < now.getUTCFullYear();
}

// ---- EPUB ----

export class EpubError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EpubError";
  }
}

/**
 * A book from the text files of an unzipped EPUB (path → content). Follows
 * container.xml to the package, reads title and author, and takes the spine's
 * documents in order as chapters: a document's first heading is its title,
 * its paragraphs are the text. Front and back matter without paragraphs is
 * dropped, and so is Project Gutenberg's licence text.
 */
export function bookFromEpub(
  files: Readonly<Record<string, string>>,
  meta: { id: string; source: BookSource },
): Book {
  const container = files["META-INF/container.xml"];
  if (container === undefined) throw new EpubError("No META-INF/container.xml: not an EPUB");
  const opfPath = attr(container.match(/<rootfile\b[^>]*>/)?.[0] ?? "", "full-path");
  const opf = opfPath ? files[opfPath] : undefined;
  if (!opfPath || opf === undefined) throw new EpubError("The EPUB names no package document");
  const base = opfPath.includes("/") ? opfPath.slice(0, opfPath.lastIndexOf("/") + 1) : "";

  const title = text(opf.match(/<dc:title\b[^>]*>([\s\S]*?)<\/dc:title>/)?.[1] ?? "") || "Untitled";
  const author = text(opf.match(/<dc:creator\b[^>]*>([\s\S]*?)<\/dc:creator>/)?.[1] ?? "") || "Unknown";

  const manifest = new Map<string, string>();
  for (const tag of opf.match(/<item\b[^>]*>/g) ?? []) {
    const id = attr(tag, "id");
    const href = attr(tag, "href");
    if (id && href) manifest.set(id, resolvePath(base, decodeURIComponent(href)));
  }
  const spine = (opf.match(/<itemref\b[^>]*>/g) ?? []).map((tag) => attr(tag, "idref"));

  const chapters: Chapter[] = [];
  for (const idref of spine) {
    const path = idref ? manifest.get(idref) : undefined;
    const doc = path ? files[path] : undefined;
    if (doc === undefined) continue;
    const body = doc.match(/<body\b[^>]*>([\s\S]*)<\/body>/)?.[1] ?? doc;
    const paragraphs = [...body.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)]
      .map((m) => text(m[1]!))
      .filter((p) => wordsOf(p).length > 0 && !/project gutenberg/i.test(p));
    if (paragraphs.length === 0) continue;
    const heading = text(body.match(/<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/)?.[1] ?? "");
    chapters.push({ title: heading || `Part ${chapters.length + 1}`, paragraphs });
  }
  if (chapters.length === 0) throw new EpubError("The EPUB has no readable text");

  const sample = chapters.flatMap((c) => c.paragraphs).slice(0, 200).join(" ");
  return { id: meta.id, title, author, source: meta.source, difficulty: difficultyOf(sample), chapters };
}

function attr(tag: string, name: string): string | null {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`));
  return m ? (m[2] ?? m[3] ?? "") : null;
}

function resolvePath(base: string, href: string): string {
  const parts = (base + href.replace(/#.*$/, "")).split("/");
  const out: string[] = [];
  for (const part of parts) {
    if (part === "..") out.pop();
    else if (part !== "." && part !== "") out.push(part);
  }
  return out.join("/");
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** Markup to plain text: tags dropped, entities decoded, white space collapsed. */
function text(markup: string): string {
  return markup
    .replace(/<br\s*\/?>/g, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, e: string) => {
      if (e[0] === "#") {
        const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
      }
      return ENTITIES[e.toLowerCase()] ?? whole;
    })
    .replace(/\s+/g, " ")
    .trim();
}

// ---- Validation ----

const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

/** Reads a book sent by the app; throws with the first problem. */
export function parseBook(value: unknown): Book {
  const fail = (what: string): never => {
    throw new EpubError(`Invalid book: ${what}`);
  };
  if (typeof value !== "object" || value === null) fail("not an object");
  const v = value as Record<string, unknown>;
  const allowed = new Set(["id", "title", "author", "source", "difficulty", "chapters"]);
  for (const key of Object.keys(v)) if (!allowed.has(key)) fail(`unknown field ${key}`);
  if (typeof v.id !== "string" || !ID.test(v.id)) fail("id");
  if (typeof v.title !== "string" || v.title.length === 0 || v.title.length > 300) fail("title");
  if (typeof v.author !== "string" || v.author.length > 300) fail("author");
  if (!(BOOK_SOURCES as readonly unknown[]).includes(v.source)) fail("source");
  if (!(DIFFICULTIES as readonly unknown[]).includes(v.difficulty)) fail("difficulty");
  if (!Array.isArray(v.chapters) || v.chapters.length === 0 || v.chapters.length > 2000) fail("chapters");
  const chapters = (v.chapters as unknown[]).map((c, i): Chapter => {
    if (typeof c !== "object" || c === null) return fail(`chapters[${i}]`);
    const { title, paragraphs, ...rest } = c as Record<string, unknown>;
    if (Object.keys(rest).length > 0) fail(`chapters[${i}] has unknown fields`);
    if (typeof title !== "string" || title.length > 300) fail(`chapters[${i}].title`);
    if (!Array.isArray(paragraphs) || paragraphs.length === 0 || !paragraphs.every((p) => typeof p === "string")) {
      fail(`chapters[${i}].paragraphs`);
    }
    return { title: title as string, paragraphs: paragraphs as string[] };
  });
  return {
    id: v.id as string,
    title: v.title as string,
    author: v.author as string,
    source: v.source as BookSource,
    difficulty: v.difficulty as Difficulty,
    chapters,
  };
}

/** Reads a library entry sent by the app. Throws InvalidSubmission. */
export function parseBookSummary(body: unknown): BookSummary {
  const o = readFields(body, "body", ["id", "title", "author", "source", "difficulty", "chapters", "words"]);
  const fail = (key: string): never => {
    throw new InvalidSubmission(key, "is not valid");
  };
  if (typeof o.id !== "string" || !ID.test(o.id)) fail("id");
  if (typeof o.title !== "string" || o.title.length === 0 || o.title.length > 300) fail("title");
  if (typeof o.author !== "string" || o.author.length > 300) fail("author");
  if (!(BOOK_SOURCES as readonly unknown[]).includes(o.source)) fail("source");
  if (!(DIFFICULTIES as readonly unknown[]).includes(o.difficulty)) fail("difficulty");
  for (const key of ["chapters", "words"]) if (!Number.isSafeInteger(o[key]) || (o[key] as number) < 0) fail(key);
  return o as unknown as BookSummary;
}

export function summarizeBook(book: Book): BookSummary {
  return {
    id: book.id,
    title: book.title,
    author: book.author,
    source: book.source,
    difficulty: book.difficulty,
    chapters: book.chapters.length,
    words: book.chapters.reduce((n, c) => n + c.paragraphs.reduce((m, p) => m + wordsOf(p).length, 0), 0),
  };
}

/** Characters a chapter costs in Azure TTS, the unit of the F0 allowance. */
export function chapterCharacters(chapter: Chapter): number {
  return chapter.paragraphs.reduce((n, p) => n + p.length, 0);
}

// ---- Audio segments and word timing ----

/** Part of one paragraph: characters `from` to `to`. */
export interface Piece {
  paragraph: number;
  from: number;
  to: number;
}

/** Text read in one TTS request: whole paragraphs, or parts of a long one cut between sentences. */
export interface AudioSegment {
  pieces: Piece[];
  /** The text sent to TTS: the pieces joined by a blank line. */
  text: string;
}

/**
 * Splits a chapter into segments of up to `maxCharacters`: whole paragraphs
 * where they fit, and a longer paragraph cut between sentences (or, for one
 * huge sentence, between words), so stored audio stays small.
 */
export function audioSegments(chapter: Chapter, maxCharacters: number = SEGMENT_CHARACTERS): AudioSegment[] {
  const pieces = chapter.paragraphs.flatMap((p, i) => cut(p, i, maxCharacters));
  const segments: AudioSegment[] = [];
  let current: Piece[] = [];
  let length = 0;
  for (const piece of pieces) {
    const size = piece.to - piece.from;
    if (current.length > 0 && length + 2 + size > maxCharacters) {
      segments.push(segmentOf(chapter, current));
      current = [];
      length = 0;
    }
    length += (current.length > 0 ? 2 : 0) + size;
    current.push(piece);
  }
  if (current.length > 0) segments.push(segmentOf(chapter, current));
  return segments;
}

function cut(paragraph: string, index: number, max: number): Piece[] {
  const pieces: Piece[] = [];
  let from = 0;
  while (paragraph.length - from > max) {
    const window = paragraph.slice(from, from + max);
    // The last sentence end in the window, else the last space, else a hard cut.
    const sentence = Math.max(...[...window.matchAll(/[.?!;:]["”’)]*\s/g)].map((m) => m.index + m[0].length - 1), -1);
    const space = window.lastIndexOf(" ");
    const at = sentence > 0 ? sentence : space > 0 ? space : max;
    pieces.push({ paragraph: index, from, to: from + at });
    from += at;
    while (paragraph[from] === " ") from++;
  }
  if (from < paragraph.length) pieces.push({ paragraph: index, from, to: paragraph.length });
  return pieces;
}

function segmentOf(chapter: Chapter, pieces: Piece[]): AudioSegment {
  return { pieces, text: pieces.map((p) => chapter.paragraphs[p.paragraph]!.slice(p.from, p.to)).join("\n\n") };
}

/** The index of the segment that reads a place in a paragraph, or its start; 0 if none does. */
export function segmentForParagraph(segments: readonly AudioSegment[], paragraph: number, offset = 0): number {
  return segments.reduce((found, seg, i) => (seg.pieces.some((p) => p.paragraph === paragraph && p.from <= offset) ? i : found), 0);
}

/** One spoken word: where it is in the segment's text and when it is said, in ms from the segment's start. */
export interface WordTiming {
  offset: number;
  length: number;
  start: number;
  end: number;
}

/** Stored audio of one segment: MP3 as base64, and its word timings. */
export interface SegmentAudio {
  audio: string;
  words: WordTiming[];
}

/** Largest stored segment: about 2 minutes of 32 kbit/s MP3 in base64, with timings. */
export const MAX_SEGMENT_AUDIO_BYTES = 1024 * 1024;

/** Reads stored segment audio; throws with the first problem. */
export function parseSegmentAudio(value: unknown): SegmentAudio {
  const fail = (what: string): never => {
    throw new EpubError(`Invalid segment audio: ${what}`);
  };
  if (typeof value !== "object" || value === null) fail("not an object");
  const v = value as Record<string, unknown>;
  if (Object.keys(v).some((k) => k !== "audio" && k !== "words")) fail("unknown field");
  if (typeof v.audio !== "string" || v.audio.length === 0 || !/^[A-Za-z0-9+/]+=*$/.test(v.audio)) fail("audio");
  if (!Array.isArray(v.words)) fail("words");
  const words = (v.words as unknown[]).map((w, i): WordTiming => {
    const o = (typeof w === "object" && w !== null ? w : fail(`words[${i}]`)) as Record<string, unknown>;
    const n = (k: string) => (typeof o[k] === "number" && Number.isFinite(o[k]) && (o[k] as number) >= 0 ? (o[k] as number) : fail(`words[${i}].${k}`));
    return { offset: n("offset"), length: n("length"), start: n("start"), end: n("end") };
  });
  return { audio: v.audio as string, words };
}

/** The word being said at `ms`: the last word that started by then, or null before the first. */
export function wordAt(words: readonly WordTiming[], ms: number): WordTiming | null {
  let lo = 0;
  let hi = words.length - 1;
  let found: WordTiming | null = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (words[mid]!.start <= ms) {
      found = words[mid]!;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

/** Where a position in a segment's text falls: which paragraph of the chapter, and where in it. */
export function locate(seg: AudioSegment, offset: number): { paragraph: number; offset: number } {
  let at = offset;
  for (const [i, piece] of seg.pieces.entries()) {
    const length = piece.to - piece.from;
    if (at < length || i === seg.pieces.length - 1) return { paragraph: piece.paragraph, offset: piece.from + Math.min(at, length) };
    at -= length + 2;
  }
  return { paragraph: 0, offset: 0 };
}
