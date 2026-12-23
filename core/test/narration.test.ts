import { describe, expect, it } from "vitest";
import { matchNarration, narratedSpan, narratedStart, narratedWordAt, parseNarratorChoice, sectionsFor, withPart, type HeardWord, type NarratorSection } from "../src/index";
import passage from "../../content/diagnostic-passage.v1.json";
import ranges from "../../content/range-catalogue.v1.json";

// Real sentences, in chapters of ten paragraphs.
const sentences = (ranges as { items: { examples: string[] }[] }).items.flatMap((i) => i.examples);
const chapters = Array.from({ length: 5 }, (_, c) => ({
  title: `Chapter ${c + 1}`,
  paragraphs: Array.from({ length: 10 }, (_, p) => sentences.slice(c * 30 + p * 3, c * 30 + p * 3 + 3).join(" ")),
}));
const book = { chapters };

/** What a recogniser would give for a text read at 3 words a second from `at`. */
function heard(text: string, at = 0): HeardWord[] {
  return text.split(/\s+/).map((word, i) => ({ word, start: at + i / 3, end: at + i / 3 + 0.3 }));
}
const text = (c: number) => chapters[c]!.paragraphs.join(" ");
const intro = "Chapter two of a book by somebody. This is a LibriVox recording. All LibriVox recordings are in the public domain. For more information or to volunteer please visit librivox dot org.";

describe("matchNarration", () => {
  it("times every word of the chapter and leaves the introduction out", () => {
    const words = [...heard(intro), ...heard(text(1), 100), ...heard("End of chapter two. Recording by Jane Doe.", 900)];
    const [found, ...others] = matchNarration(book, words);
    expect(others).toEqual([]);
    expect(found!.chapter).toBe(1);
    expect(found!.words[0]).toEqual([0, 0, expect.any(Number), 100_000, 100_300]);
    expect(new Set(found!.words.map((w) => w[0])).size).toBe(10);
    const [paragraph, offset, length] = found!.words[40]!;
    expect(chapters[1]!.paragraphs[paragraph]!.slice(offset, offset + length)).toMatch(/^[\p{L}\p{N}'’]+$/u);
  });

  it("gives misheard words a time between their neighbours", () => {
    const words = heard(text(2)).map((w, i) => (i % 6 === 3 ? { ...w, word: "blah" } : w));
    const [found] = matchNarration(book, words);
    const times = found!.words.map((w) => w[3]);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    // Compare with a perfect hearing: nearly all words are there, at about the right time.
    const [perfect] = matchNarration(book, heard(text(2)));
    expect(found!.words.length).toBeGreaterThan(perfect!.words.length * 0.95);
    const at = new Map(perfect!.words.map((w) => [`${w[0]}-${w[1]}`, w[3]]));
    expect(Math.max(...found!.words.map((w) => Math.abs(w[3] - at.get(`${w[0]}-${w[1]}`)!)))).toBeLessThan(1000);
  });

  it("finds two chapters read in one section", () => {
    expect(matchNarration(book, [...heard(text(3)), ...heard("Chapter five.", 700), ...heard(text(4), 710)]).map((c) => c.chapter)).toEqual([3, 4]);
  });

  it("finds nothing in a recording of something else", () => {
    expect(matchNarration(book, heard((passage as { chunks: { text: string }[] }).chunks.map((c) => c.text).join(" ")))).toEqual([]);
    expect(matchNarration(book, [])).toEqual([]);
  });

  it("copes with words the recogniser could not place in time", () => {
    const words = heard(text(0)).map((w, i) => (i % 10 === 5 ? { word: w.word } : w));
    const [found] = matchNarration(book, words);
    expect(found!.words.every((w) => Number.isFinite(w[3]) && w[4] >= w[3])).toBe(true);
  });
});

describe("a narrated chapter", () => {
  const part = (section: number, paragraph: number) => ({ section, url: `https://archive.org/${section}.mp3`, words: [[paragraph, 0, 3, 1000, 1200], [paragraph, 4, 5, 1300, 1800]] as [number, number, number, number, number][] });
  const chapter = withPart(withPart(null, 7, part(2, 5)), 7, part(1, 0));

  it("keeps its parts in the order of the text, once each, from one recording", () => {
    expect(chapter.parts.map((p) => p.section)).toEqual([1, 2]);
    expect(withPart(chapter, 7, part(1, 0)).parts).toHaveLength(2);
    expect(withPart(chapter, 8, part(1, 0)).parts).toHaveLength(1);
  });

  it("knows where a paragraph and a sentence start", () => {
    expect(narratedStart(chapter, 3)).toEqual({ part: 1, ms: 1000 });
    expect(narratedStart(chapter, 6)).toBeNull();
    expect(narratedSpan(chapter, 5, 4, 9)).toEqual({ url: "https://archive.org/2.mp3", from: 1300, to: 1800 });
    expect(narratedSpan(chapter, 5, 20, 30)).toBeNull();
    expect(narratedWordAt(chapter.parts[0]!.words, 1250)![1]).toBe(0);
    expect(narratedWordAt(chapter.parts[0]!.words, 10)).toBeNull();
  });
});

describe("sectionsFor", () => {
  const sections: NarratorSection[] = Array.from({ length: 10 }, (_, i) => ({ number: i + 1, title: "", url: "", seconds: 600 }));
  it("guesses by length, one section early", () => {
    expect(sectionsFor(book, 0, sections)).toEqual([1, 2, 3, 4]);
    const middle = sectionsFor(book, 2, sections);
    expect(middle[0]).toBeGreaterThanOrEqual(3);
    expect(middle[0]).toBeLessThanOrEqual(5);
  });
  it("reads a choice", () => {
    expect(parseNarratorChoice({ recording: 253, wanted: [1, 2] })).toEqual({ recording: 253, wanted: [1, 2] });
    expect(parseNarratorChoice({ recording: "253", wanted: [1] })).toBeNull();
  });
});
