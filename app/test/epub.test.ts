import { describe, expect, it } from "vitest";
import { strToU8, zipSync } from "fflate";
import { epubToBook, fileBookId } from "../src/reading/epub";

const files = {
  "mimetype": strToU8("application/epub+zip"),
  "META-INF/container.xml": strToU8(`<container><rootfiles><rootfile full-path="content.opf"/></rootfiles></container>`),
  "content.opf": strToU8(`<package><metadata><dc:title>Emma</dc:title><dc:creator>Jane Austen</dc:creator></metadata>
    <manifest><item id="c1" href="c1.xhtml"/><item id="img" href="cover.jpg"/></manifest><spine><itemref idref="c1"/></spine></package>`),
  "c1.xhtml": strToU8(`<html><body><h1>Volume I</h1><p>Emma Woodhouse, handsome, clever, and rich.</p></body></html>`),
  "cover.jpg": new Uint8Array([255, 216, 255]),
};

describe("epubToBook", () => {
  it("unzips an EPUB and reads it into a book", () => {
    const book = epubToBook(zipSync(files), { id: "epub-1", source: "epub" });
    expect(book).toMatchObject({ title: "Emma", author: "Jane Austen", chapters: [{ title: "Volume I", paragraphs: ["Emma Woodhouse, handsome, clever, and rich."] }] });
  });

  it("refuses a file that is not a ZIP", () => {
    expect(() => epubToBook(new Uint8Array([1, 2, 3]), { id: "epub-1", source: "epub" })).toThrow(/not an EPUB/);
  });

  it("gives the same file the same id", async () => {
    const zip = zipSync(files);
    expect(await fileBookId(zip)).toMatch(/^epub-[0-9a-f]{16}$/);
    expect(await fileBookId(zip)).toBe(await fileBookId(zipSync(files)));
  });
});
