// The Fresh Passage: a short text, new in every Pronunciation Diagnosis and
// never repeated, so progress is not just familiarity with the Diagnostic
// Passage. Haiku writes it; the core decides whether it can be used.
import type { Catalogue } from "./content/catalogue";
import { PASSAGE_ANNOTATIONS } from "./content/catalogue";
import { wordsOf, type Lexicon } from "./content/lexicon";
import { containsWords, MAX_CHUNK_SENTENCES, passageCoverage, sentencesOf, type Chunk } from "./content/passage";
import { SCHEMA_VERSION } from "./session";

/** A Fresh Passage is 60–80 words long. */
export const FRESH_PASSAGE_WORDS = { min: 60, max: 80 } as const;
/** Each catalogue item needs at least this many opportunities (a 70-word text easily has 3 of each). */
export const FRESH_MIN_OPPORTUNITIES = 2;
/** Haiku gets this many tries to write a passage that passes. */
export const FRESH_PASSAGE_TRIES = 3;

/** One stored Fresh Passage. */
export interface FreshPassage {
  id: string;
  learnerId: string;
  schemaVersion: typeof SCHEMA_VERSION;
  createdAt: string;
  /** The skill prompt that produced it, and the model that ran it. */
  promptVersion: number;
  model: string;
  catalogueVersion: number;
  title: string;
  chunks: Chunk[];
  /** Opportunities per catalogue code, as checked. */
  coverage: Record<string, number>;
}

/** What Haiku returns: a title and chunks with annotations. */
export interface FreshPassageDraft {
  title: string;
  chunks: Chunk[];
}

/** The JSON schema Haiku's answer must follow. */
export const FRESH_PASSAGE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "chunks"],
  properties: {
    title: { type: "string" },
    chunks: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["text", "annotations"],
        properties: {
          text: { type: "string" },
          annotations: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["type", "at"],
              properties: {
                type: { type: "string", enum: [...PASSAGE_ANNOTATIONS] },
                at: { type: "string" },
              },
            },
          },
        },
      },
    },
  },
} as const;

/** Reads Haiku's answer into a draft; null if it is not one. */
export function readDraft(value: unknown): FreshPassageDraft | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  if (typeof v.title !== "string" || !Array.isArray(v.chunks)) return null;
  const chunks: Chunk[] = [];
  for (const c of v.chunks) {
    if (typeof c !== "object" || c === null || typeof (c as Chunk).text !== "string") return null;
    const annotations = Array.isArray((c as Chunk).annotations) ? (c as Chunk).annotations : [];
    if (!annotations.every((a) => typeof a?.at === "string" && (PASSAGE_ANNOTATIONS as readonly string[]).includes(a?.type))) {
      return null;
    }
    chunks.push({ text: (c as Chunk).text.trim(), annotations: annotations.map((a) => ({ type: a.type, at: a.at })) });
  }
  return { title: v.title.trim(), chunks };
}

/**
 * What keeps a draft from being used as a Fresh Passage; empty when it passes.
 * It must be 60–80 words in chunks of a sentence or two, every annotation must
 * be words of its chunk, every catalogue item needs FRESH_MIN_OPPORTUNITIES,
 * and its text must differ from every text in `used` (fingerprints).
 */
export function freshPassageProblems(
  draft: FreshPassageDraft,
  catalogue: Catalogue,
  lexicon: Lexicon,
  used: ReadonlySet<string>,
): string[] {
  const problems: string[] = [];
  const words = draft.chunks.flatMap((c) => wordsOf(c.text)).length;
  if (draft.chunks.length === 0) problems.push("There are no chunks.");
  if (words < FRESH_PASSAGE_WORDS.min || words > FRESH_PASSAGE_WORDS.max) {
    problems.push(`It has ${words} words; it needs ${FRESH_PASSAGE_WORDS.min} to ${FRESH_PASSAGE_WORDS.max}.`);
  }
  draft.chunks.forEach((c, i) => {
    const n = sentencesOf(c.text).length;
    if (n === 0 || n > MAX_CHUNK_SENTENCES) problems.push(`Chunk ${i + 1} has ${n} sentences; each chunk needs 1 or 2.`);
    for (const a of c.annotations) {
      if (!containsWords(c.text, a.at)) problems.push(`Chunk ${i + 1}: the ${a.type} annotation "${a.at}" is not in its text.`);
    }
  });
  const { counts } = passageCoverage(draft, catalogue, lexicon);
  for (const item of catalogue.items) {
    const n = counts[item.code] ?? 0;
    if (n < FRESH_MIN_OPPORTUNITIES) {
      problems.push(`${item.code} (${item.title}) has ${n} opportunities; it needs at least ${FRESH_MIN_OPPORTUNITIES}.`);
    }
  }
  if (used.has(fingerprint(draft.chunks.map((c) => c.text).join(" ")))) problems.push("This text was used before.");
  return problems;
}

/** A text reduced to its words, so the same text with other punctuation or capitals counts as used. */
export function fingerprint(text: string): string {
  return wordsOf(text).join(" ");
}

export function newFreshPassage(
  draft: FreshPassageDraft,
  meta: { id: string; learnerId: string; now: Date; promptVersion: number; model: string },
  catalogue: Catalogue,
  lexicon: Lexicon,
): FreshPassage {
  return {
    id: meta.id,
    learnerId: meta.learnerId,
    schemaVersion: SCHEMA_VERSION,
    createdAt: meta.now.toISOString(),
    promptVersion: meta.promptVersion,
    model: meta.model,
    catalogueVersion: catalogue.version,
    title: draft.title,
    chunks: draft.chunks,
    coverage: passageCoverage(draft, catalogue, lexicon).counts,
  };
}

/** Reads a stored Fresh Passage; null if it is not one. */
export function parseFreshPassage(value: unknown): FreshPassage | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  const draft = readDraft(v);
  if (!draft || v.schemaVersion !== SCHEMA_VERSION) return null;
  if (typeof v.id !== "string" || typeof v.learnerId !== "string" || typeof v.createdAt !== "string") return null;
  if (typeof v.promptVersion !== "number" || typeof v.model !== "string" || typeof v.catalogueVersion !== "number") return null;
  if (typeof v.coverage !== "object" || v.coverage === null) return null;
  return {
    id: v.id,
    learnerId: v.learnerId,
    schemaVersion: SCHEMA_VERSION,
    createdAt: v.createdAt,
    promptVersion: v.promptVersion,
    model: v.model,
    catalogueVersion: v.catalogueVersion,
    title: draft.title,
    chunks: draft.chunks,
    coverage: v.coverage as Record<string, number>,
  };
}
