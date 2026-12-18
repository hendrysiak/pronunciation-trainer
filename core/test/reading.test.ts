import { describe, expect, it } from "vitest";
import {
  audioSegments,
  bookFromEpub,
  difficultyOf,
  EpubError,
  euPublicDomain,
  locate,
  parseBook,
  parseSegmentAudio,
  segmentForParagraph,
  summarizeBook,
  wordAt,
  type Chapter,
} from "../src/index";

/** A minimal EPUB 3 as its unzipped text files. */
const epub: Record<string, string> = {
  "META-INF/container.xml": `<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`,
  "OEBPS/content.opf": `<package xmlns="http://www.idpf.org/2007/opf" version="3.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title id="t">Pride and Prejudice</dc:title>
    <dc:creator id="a">Jane Austen</dc:creator>
  </metadata>
  <manifest>
    <item id="cover" href="text/cover.xhtml" media-type="application/xhtml+xml"/>
    <item id="c1" href="text/chapter%201.xhtml" media-type="application/xhtml+xml"/>
    <item id="c2" href="text/chapter-2.xhtml" media-type="application/xhtml+xml"/>
    <item id="lic" href="text/licence.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine><itemref idref="cover"/><itemref idref="c1"/><itemref idref="c2"/><itemref idref="lic"/></spine>
</package>`,
  "OEBPS/text/cover.xhtml": `<html><body><img src="cover.jpg"/></body></html>`,
  "OEBPS/text/chapter 1.xhtml": `<html><body><section><h2>Chapter <span>I</span></h2>
    <p>It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife.</p>
    <p class="x">&#8220;My dear Mr.&nbsp;Bennet,&#8221; said his lady to him one day, &amp; so on.</p></section></body></html>`,
  "OEBPS/text/chapter-2.xhtml": `<html><body><p>Mr. Bennet was among the earliest<br/>of those who waited on Mr. Bingley.</p></body></html>`,
  "OEBPS/text/licence.xhtml": `<html><body><h2>License</h2><p>This eBook is for the use of anyone anywhere, under the Project Gutenberg License.</p></body></html>`,
};

describe("bookFromEpub", () => {
  it("reads title, author and the spine's chapters as paragraphs of plain text", () => {
    const book = bookFromEpub(epub, { id: "gutenberg-1342", source: "gutenberg" });
    expect(book).toMatchObject({ id: "gutenberg-1342", title: "Pride and Prejudice", author: "Jane Austen", source: "gutenberg" });
    expect(book.chapters).toEqual([
      {
        title: "Chapter I",
        paragraphs: [
          "It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife.",
          "“My dear Mr. Bennet,” said his lady to him one day, & so on.",
        ],
      },
      { title: "Part 2", paragraphs: ["Mr. Bennet was among the earliest of those who waited on Mr. Bingley."] },
    ]);
    expect(parseBook(JSON.parse(JSON.stringify(book)))).toEqual(book);
  });

  it("refuses a file that is not an EPUB or has no text", () => {
    expect(() => bookFromEpub({}, { id: "epub-x", source: "epub" })).toThrow(EpubError);
    const empty = { ...epub, "OEBPS/content.opf": epub["OEBPS/content.opf"]!.replace(/<spine>.*<\/spine>/, "<spine/>") };
    expect(() => bookFromEpub(empty, { id: "epub-x", source: "epub" })).toThrow(/no readable text/);
  });
});

describe("parseBook", () => {
  const book = { id: "epub-abc", title: "T", author: "A", source: "epub", difficulty: "standard", chapters: [{ title: "1", paragraphs: ["Hi."] }] };
  it("refuses unknown fields, unsafe ids and empty chapters", () => {
    expect(() => parseBook({ ...book, audio: "x" })).toThrow(/unknown field/);
    expect(() => parseBook({ ...book, id: "../state" })).toThrow(/id/);
    expect(() => parseBook({ ...book, chapters: [{ title: "1", paragraphs: [] }] })).toThrow(/paragraphs/);
  });
  it("summarises a book for the library", () => {
    expect(summarizeBook(parseBook(book))).toEqual({ id: "epub-abc", title: "T", author: "A", source: "epub", difficulty: "standard", chapters: 1, words: 1 });
  });
});

describe("difficultyOf", () => {
  it("tags short plain sentences easier and long learned ones harder", () => {
    expect(difficultyOf("The cat sat on the mat. It was a good day. We had fun.")).toBe("easier");
    expect(
      difficultyOf(
        "Notwithstanding the considerable inconvenience occasioned by such unprecedented circumstances, the administration, deliberating extensively upon the constitutional implications, ultimately determined that comprehensive investigation was indispensable.",
      ),
    ).toBe("harder");
  });
});

describe("euPublicDomain", () => {
  const now = new Date("2026-12-18T00:00:00Z");
  it("needs the author dead for more than 70 full years", () => {
    expect(euPublicDomain(1817, now)).toBe(true);
    expect(euPublicDomain(1955, now)).toBe(true);
    expect(euPublicDomain(1956, now)).toBe(false); // free from 1 January 2027
    expect(euPublicDomain(null, now)).toBe(false);
  });
});

describe("audio segments and word timing", () => {
  const chapter: Chapter = { title: "1", paragraphs: ["a".repeat(600), "b".repeat(600), "c".repeat(600), "d".repeat(2000)] };

  it("groups whole paragraphs up to the size", () => {
    const segments = audioSegments(chapter, 1500);
    expect(segments.slice(0, 2).map((s) => s.pieces.map((p) => p.paragraph))).toEqual([[0, 1], [2]]);
    expect(segments[0]!.text).toBe(`${"a".repeat(600)}\n\n${"b".repeat(600)}`);
    expect(segments.every((s) => s.text.length <= 1500)).toBe(true);
  });

  it("cuts a long paragraph between sentences, so no segment is over the size", () => {
    const sentence = "This sentence has exactly fifty characters in it. ";
    const long: Chapter = { title: "1", paragraphs: [sentence.repeat(70).trim()] };
    const segments = audioSegments(long, 1500);
    expect(segments.length).toBe(3);
    for (const seg of segments) {
      expect(seg.text.length).toBeLessThanOrEqual(1500);
      expect(seg.text.endsWith(".")).toBe(true);
    }
    // The pieces cover the paragraph without gaps.
    expect(segments.map((s) => s.text).join(" ")).toBe(long.paragraphs[0]);
    const second = segments[1]!;
    expect(locate(second, 0)).toEqual({ paragraph: 0, offset: second.pieces[0]!.from });
  });

  it("finds the word being said and where it is in the chapter", () => {
    const words = [
      { offset: 0, length: 3, start: 0, end: 200 },
      { offset: 602, length: 3, start: 900, end: 1100 },
    ];
    expect(wordAt(words, -1)).toBeNull();
    expect(wordAt(words, 500)).toBe(words[0]);
    expect(wordAt(words, 950)).toBe(words[1]);
    const segment = audioSegments(chapter, 1500)[0]!;
    expect(locate(segment, 602)).toEqual({ paragraph: 1, offset: 0 });
    expect(locate(segment, 10)).toEqual({ paragraph: 0, offset: 10 });
    expect(segmentForParagraph(audioSegments(chapter, 1500), 2)).toBe(1);
  });

  it("reads stored segment audio strictly", () => {
    expect(parseSegmentAudio({ audio: "SUQz", words: [{ offset: 0, length: 2, start: 0, end: 5 }] }).words).toHaveLength(1);
    expect(() => parseSegmentAudio({ audio: "<script>", words: [] })).toThrow(/audio/);
    expect(() => parseSegmentAudio({ audio: "SUQz", words: [{ offset: -1 }] })).toThrow(/words\[0\]/);
  });
});
