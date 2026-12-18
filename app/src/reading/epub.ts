import { bookFromEpub, EpubError, type Book, type BookSource } from "@pronunciation-trainer/core";
import { unzipSync } from "fflate";

/** Files of an EPUB that hold text the reader needs; images and fonts are skipped. */
const TEXT_FILE = /\.(xml|opf|xhtml|html|htm|ncx)$/i;

/** Unzips an EPUB and parses it into a Book with the core. Throws EpubError. */
export function epubToBook(bytes: Uint8Array, meta: { id: string; source: BookSource }): Book {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes, { filter: (file) => TEXT_FILE.test(file.name) });
  } catch {
    throw new EpubError("The file is not a ZIP archive, so not an EPUB");
  }
  const decoder = new TextDecoder();
  const files: Record<string, string> = {};
  for (const [path, data] of Object.entries(entries)) files[path] = decoder.decode(data);
  // A Standard Ebooks file says so in its package document.
  const fromSe = meta.source === "epub" && Object.entries(files).some(([p, t]) => p.endsWith(".opf") && t.includes("standardebooks.org"));
  return bookFromEpub(files, fromSe ? { ...meta, source: "standard-ebooks" } : meta);
}

/** A stable id for an imported file: the same EPUB imported twice replaces itself. */
export async function fileBookId(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new Uint8Array(bytes)));
  return `epub-${[...digest.slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}
