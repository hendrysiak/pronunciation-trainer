// Passages read aloud in a Pronunciation Diagnosis, and how well they cover the
// Error Catalogue: opportunities per item, counted with the lexicon and the
// passage's prosodic annotations.
import { phonemeOpportunities, selects } from "../detector";
import type { Segment } from "../phonemes";
import { PASSAGE_ANNOTATIONS, type Catalogue, type PassageAnnotation } from "./catalogue";
import { pronunciations, wordsOf, type Lexicon } from "./lexicon";
import { Reader } from "./reader";

/** Each catalogue item must have at least this many opportunities in the Diagnostic Passage. */
export const MIN_PASSAGE_OPPORTUNITIES = 3;
/** A chunk is recorded in one go: a sentence or two. */
export const MAX_CHUNK_SENTENCES = 2;

export interface Annotation {
  type: PassageAnnotation;
  /** The words in the chunk that carry it, e.g. the contrastive word or the whole question. */
  at: string;
}

export interface Chunk {
  text: string;
  annotations: Annotation[];
}

/**
 * A text read aloud in chunks. The Diagnostic Passage is versioned: a new
 * version starts a new Baseline, because results on different texts are never
 * compared.
 */
export interface Passage {
  version: number;
  /** The Error Catalogue version whose items the passage was checked against. */
  catalogueVersion: number;
  title: string;
  chunks: Chunk[];
}

/** Reads and validates a passage; every annotation's `at` must be words of its chunk. */
export function loadPassage(data: unknown, catalogue: Catalogue): Passage {
  const r = new Reader();
  const root = r.object(data, "passage");
  r.noExtraKeys(root, ["version", "catalogueVersion", "title", "chunks"], "passage");
  const catalogueVersion = r.number(root.catalogueVersion, "passage.catalogueVersion", { integer: true, min: 1 });
  if (catalogueVersion !== catalogue.version) {
    r.fail("passage.catalogueVersion", `is ${catalogueVersion} but the loaded Error Catalogue is v${catalogue.version}`);
  }
  const passage: Passage = {
    version: r.number(root.version, "passage.version", { integer: true, min: 1 }),
    catalogueVersion,
    title: r.string(root.title, "passage.title"),
    chunks: r.array(root.chunks, "passage.chunks", (v, p) => readChunk(r, v, p), { minLength: 1 }),
  };
  r.throwIfAny("Passage");
  return passage;
}

/** Reads one chunk: its text and the annotations on words of it. */
export function readChunk(r: Reader, value: unknown, path: string): Chunk {
  const o = r.object(value, path);
  r.noExtraKeys(o, ["text", "annotations"], path);
  const text = r.string(o.text, `${path}.text`);
  const annotations = r.optionalArray(o.annotations, `${path}.annotations`, (a, q) => {
    const ao = r.object(a, q);
    r.noExtraKeys(ao, ["type", "at"], q);
    const at = r.string(ao.at, `${q}.at`);
    if (at && !containsWords(text, at)) r.fail(`${q}.at`, `"${at}" is not in the chunk's text`);
    return { type: r.oneOf(ao.type, PASSAGE_ANNOTATIONS, `${q}.type`), at };
  }) ?? [];
  const sentences = sentencesOf(text).length;
  if (sentences === 0 || sentences > MAX_CHUNK_SENTENCES) {
    r.fail(`${path}.text`, `has ${sentences} sentences; a chunk holds 1 to ${MAX_CHUNK_SENTENCES}`);
  }
  return { text, annotations };
}

export interface PassageCoverage {
  /** Opportunities per catalogue code, every item listed. */
  counts: Record<string, number>;
  /** Words the lexicon lacks, each once; they add no opportunities. */
  missingWords: string[];
}

/**
 * Counts the opportunities for every catalogue item in a passage, the way the
 * detectors find them in a recording: phonemes in context from the lexicon's
 * first pronunciation of each word, words of enough syllables, weak-form words
 * not at the end of a sentence, word pairs within a phrase, and sentences long
 * enough or carrying an annotation the item looks for.
 */
export function passageCoverage(passage: Pick<Passage, "chunks">, catalogue: Catalogue, lexicon: Lexicon): PassageCoverage {
  const missing = new Set<string>();
  const say = (word: string): Segment[] | null => {
    const first = pronunciations(lexicon, word)[0];
    if (!first) missing.add(word);
    return first ?? null;
  };
  const sentences = passage.chunks.flatMap((c) => sentencesOf(c.text));
  const annotations = passage.chunks.flatMap((c) => c.annotations.map((a) => a.type));
  const counts: Record<string, number> = {};

  for (const item of catalogue.items) {
    const d = item.detector;
    let n = 0;
    for (const sentence of sentences) {
      const words = wordsOf(sentence);
      switch (d.kind) {
        case "phoneme":
          for (const w of words) {
            const s = say(w);
            if (s) n += phonemeOpportunities(d, s).length;
          }
          break;
        case "word-stress":
          for (const w of words) {
            const s = say(w);
            if (s && s.filter((x) => x.stress !== null).length >= d.opportunities.minSyllables) n++;
          }
          break;
        case "function-word":
          words.forEach((w, i) => {
            if (Object.hasOwn(d.opportunities.weakForms, w) && !(d.opportunities.notUtteranceFinal && i === words.length - 1)) n++;
          });
          break;
        case "word-pair":
          for (const phrase of sentence.split(/[,;:—–()"]/)) {
            const said = wordsOf(phrase).map(say);
            for (let i = 0; i + 1 < said.length; i++) {
              const end = said[i]?.at(-1);
              const start = said[i + 1]?.[0];
              if (!end || !start) continue;
              const match = d.opportunities.some(
                (rule) => rule.firstEndsWith.some((x) => selects(x, end)) && rule.secondStartsWith.some((x) => selects(x, start)),
              );
              if (match) n++;
            }
          }
          break;
        case "utterance":
          if (d.opportunities.minWords !== undefined && words.length >= d.opportunities.minWords) n++;
          break;
      }
    }
    if (d.kind === "utterance") n += annotations.filter((a) => d.opportunities.annotations?.includes(a)).length;
    counts[item.code] = n;
  }
  return { counts, missingWords: [...missing] };
}

/** What keeps a passage from being a Diagnostic Passage: thin items and words the lexicon lacks. Empty when it passes. */
export function diagnosticPassageProblems(passage: Passage, catalogue: Catalogue, lexicon: Lexicon): string[] {
  const { counts, missingWords } = passageCoverage(passage, catalogue, lexicon);
  const problems = catalogue.items
    .filter((item) => (counts[item.code] ?? 0) < MIN_PASSAGE_OPPORTUNITIES)
    .map((item) => `${item.code} (${item.title}) has ${counts[item.code] ?? 0} opportunities, needs ${MIN_PASSAGE_OPPORTUNITIES}`);
  if (missingWords.length > 0) problems.push(`Not in the lexicon: ${missingWords.join(", ")}`);
  return problems;
}

/** The sentences of a text, split after . ? or ! */
export function sentencesOf(text: string): string[] {
  return text
    .split(/(?<=[.?!])\s+/)
    .map((s) => s.trim())
    .filter((s) => wordsOf(s).length > 0);
}

/** Whether `phrase` is whole words of `text`, ignoring case and punctuation. */
export function containsWords(text: string, phrase: string): boolean {
  const all = ` ${wordsOf(text).join(" ")} `;
  const part = wordsOf(phrase).join(" ");
  return part.length > 0 && all.includes(` ${part} `);
}
