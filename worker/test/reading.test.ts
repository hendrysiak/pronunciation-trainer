import { describe, expect, it } from "vitest";
import { MAX_BOOK_BYTES, summarizeBook, type Book } from "@pronunciation-trainer/core";
import { handle, type Deps } from "../src/app";
import { createGutenbergCatalogue, type BookCatalogue } from "../src/book-catalogue";
import { createReadingStore } from "../src/reading-store";
import { API, asOwner, baseDeps, get, MemoryStorage } from "./helpers";

const book: Book = {
  id: "gutenberg-1342",
  title: "Pride and Prejudice",
  author: "Jane Austen",
  source: "gutenberg",
  difficulty: "harder",
  chapters: [{ title: "Chapter I", paragraphs: ["It is a truth universally acknowledged.", "Second paragraph."] }],
};

const fakeBooks: BookCatalogue = {
  async epub(id) {
    return id === 1342 ? new Uint8Array([80, 75, 3, 4]).buffer : null;
  },
};

function setup() {
  const storage = new MemoryStorage();
  const deps: Deps = { ...baseDeps, reading: createReadingStore(storage), books: fakeBooks };
  return { storage, deps };
}

function send(method: string, path: string, body: unknown): Request {
  return new Request(`${API}${path}`, {
    method,
    headers: asOwner({ "Content-Type": "application/json" }),
    body: JSON.stringify(body),
  });
}

/** As the app does it: the text, then the library entry. */
async function importBook(deps: Deps, b: Book) {
  expect((await handle(send("PUT", `/reading/books/${b.id}`, b), deps)).status).toBe(201);
  expect((await handle(send("POST", "/reading/books", summarizeBook(b)), deps)).status).toBe(201);
}

describe("Reading Room API", () => {
  it("imports a book into the data repo and lists it in the library", async () => {
    const { storage, deps } = setup();
    await importBook(deps, book);
    expect(JSON.parse(storage.files.get("books/gutenberg-1342/book.json")!.content)).toEqual(book);
    const list = (await (await handle(get("/reading/books", asOwner()), deps)).json()) as { books: unknown[] };
    expect(list.books).toEqual([
      { id: "gutenberg-1342", title: "Pride and Prejudice", author: "Jane Austen", source: "gutenberg", difficulty: "harder", chapters: 1, words: 8 },
    ]);
    // Importing again replaces the entry instead of adding a second.
    await importBook(deps, { ...book, title: "P&P" });
    const again = (await (await handle(get("/reading/books", asOwner()), deps)).json()) as { books: { title: string }[] };
    expect(again.books.map((b) => b.title)).toEqual(["P&P"]);
    const one = await handle(get("/reading/books/gutenberg-1342", asOwner()), deps);
    expect(((await one.json()) as Book).title).toBe("P&P");
  });

  it("refuses a malformed book and unknown ids", async () => {
    const { deps } = setup();
    expect((await handle(send("POST", "/reading/books", { ...summarizeBook(book), id: "../x" }), deps)).status).toBe(400);
    expect((await handle(send("PUT", "/reading/books/gutenberg-1342", ["not a book"]), deps)).status).toBe(400);
    const huge = { ...book, chapters: [{ title: "I", paragraphs: ["a".repeat(MAX_BOOK_BYTES)] }] };
    expect((await handle(send("PUT", "/reading/books/gutenberg-1342", huge), deps)).status).toBe(413);
    expect((await handle(get("/reading/books/nope", asOwner()), deps)).status).toBe(404);
    expect((await handle(get("/reading/books/..%2Fstate.json", asOwner()), deps)).status).toBe(404);
  });

  it("stores a segment's audio once and serves it back", async () => {
    const { storage, deps } = setup();
    const path = "/reading/books/gutenberg-1342/audio/0/1";
    expect((await handle(get(path, asOwner()), deps)).status).toBe(404);
    const audio = { audio: "SUQzBAAAAAAA", words: [{ offset: 0, length: 2, start: 50, end: 300 }] };
    expect((await handle(send("PUT", path, audio), deps)).status).toBe(201);
    expect((await handle(send("PUT", path, { ...audio, audio: "AAAA" }), deps)).status).toBe(201);
    expect(await (await handle(get(path, asOwner()), deps)).json()).toEqual(audio);
    expect(storage.files.has("books/gutenberg-1342/audio/0-1.json")).toBe(true);
  });

  it("passes an EPUB from Gutenberg through", async () => {
    const { deps } = setup();
    const epub = await handle(get("/reading/gutenberg/1342/epub", asOwner()), deps);
    expect(epub.headers.get("Content-Type")).toBe("application/epub+zip");
    expect(new Uint8Array(await epub.arrayBuffer())).toEqual(new Uint8Array([80, 75, 3, 4]));
    expect((await handle(get("/reading/gutenberg/7/epub", asOwner()), deps)).status).toBe(404);
  });

  it("needs the owner and a data repo", async () => {
    const { deps } = setup();
    expect((await handle(get("/reading/books"), deps)).status).toBe(403);
    expect((await handle(get("/reading/books", asOwner()), { ...deps, reading: null })).status).toBe(503);
  });
});

describe("Gutenberg catalogue", () => {
  it("downloads an EPUB, and says when Gutenberg has none or fails", async () => {
    const answers: Record<string, () => Response> = { "1661": () => new Response("PK"), "2": () => new Response("", { status: 404 }), "3": () => new Response("", { status: 503 }) };
    const catalogue = createGutenbergCatalogue((async (url: string) => answers[/ebooks\/(\d+)\.epub3/.exec(url)![1]!]!()) as unknown as typeof fetch);
    expect(new TextDecoder().decode((await catalogue.epub(1661))!)).toBe("PK");
    expect(await catalogue.epub(2)).toBeNull();
    await expect(catalogue.epub(3)).rejects.toThrow("503");
  });
});
